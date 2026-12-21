"""Sets each alert's trigger to the discount seen in CONFIDENCE of past windows as long
as the user's patience."""
import math
import time
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from google.cloud import bigquery
from firebase_admin import firestore

from giftcard_catalog import load_url_to_brand, normalize_url
from listing_history import LISTINGS_TABLE

CONFIDENCE = 0.85
PATIENCE_DAYS = {"1m": 30, "3m": 90, "6m": 180}
MIN_EPISODES = 2
HISTORY_MULTIPLIER = 2              # need >= 2 x T scrape days of history
RECOMPUTE_INTERVAL_HOURS = 20       # full recompute at most once per window
RECOMPUTE_MAX_SECONDS = 120
RUN_DEADLINE_SECONDS = 540          # service timeout is 600s
MIN_RECOMPUTE_SECONDS = 30          # skip if less than this is left before the deadline
LOOKBACK_DAYS = {"1m": 365, "3m": 365, "6m": 548}  # 6m needs 18 months for rare deals; others skip stale data
DAY_TZ = "America/New_York"
STATE_DOC = ("system", "giftcard_auto_trigger")


def count_episodes(series: list[float | None], x: float) -> int:
    """
    Count the separate runs of days whose best discount is at least x.

    A deal that lasts several days in a row counts once.

    Args:
        series: Best discount per scrape day, oldest first. None means no deal that day.
        x: The discount to test.

    Returns:
        The number of runs.
    """
    episodes, inside = 0, False
    for best in series:
        hit = best is not None and best >= x
        episodes += hit and not inside
        inside = hit
    return episodes


def window_maxima(series: list[float | None], window: int) -> list[float]:
    """
    Find the best discount in each `window`-day window, in one pass.

    The queue holds day indexes whose values only decrease, so its front is
    always the current window's best.

    Args:
        series: Best discount per scrape day, oldest first. None means no deal that day.
        window: Window length in scrape days.

    Returns:
        One best discount per window, oldest window first. A window with no deals gives -inf.
    """
    values = [-math.inf if b is None else b for b in series]
    queue, maxima = deque(), []
    for i, v in enumerate(values):
        while queue and values[queue[-1]] <= v:
            queue.pop()
        queue.append(i)
        if queue[0] <= i - window:
            queue.popleft()
        if i >= window - 1:
            maxima.append(values[queue[0]])
    return maxima


def compute_trigger(series: list[float | None], patience_days: int) -> dict:
    """
    Pick the highest discount that shows up often enough to wait for.

    Args:
        series: Best qualifying discount per scrape day, oldest first. None means no deal.
        patience_days: How many days the user is willing to wait.

    Returns:
        {computedTrigger, episodes, historyDays, autoStatus}. autoStatus is "collecting"
        until there's enough history, "insufficient_data" if nothing qualifies, else "active".
    """
    days = len(series)
    unset = {"computedTrigger": None, "episodes": None, "historyDays": days}
    if days < HISTORY_MULTIPLIER * patience_days:
        return {**unset, "autoStatus": "collecting"}
    # Best discount in each T-day window, highest first; a window with no deals reaches nothing
    maxima = sorted(window_maxima(series, patience_days), reverse=True)
    # Highest discount reached in at least CONFIDENCE of windows
    reachable = maxima[math.ceil(CONFIDENCE * len(maxima) - 1e-9) - 1]
    # Require MIN_EPISODES so a single spike can't set the trigger; lower discounts are reached even more often
    for x in sorted({b for b in series if b is not None and b <= reachable}, reverse=True):
        episodes = count_episodes(series, x)
        if episodes >= MIN_EPISODES:
            return {"computedTrigger": x, "episodes": episodes, "historyDays": days, "autoStatus": "active"}
    return {**unset, "autoStatus": "insufficient_data"}


def build_series(run_days: list, group_best: dict, since=None) -> list[float | None]:
    """
    Turn a group's daily bests into a series over the days the scraper ran.

    Days with no scrape run are skipped.

    Args:
        run_days: Sorted days the scraper ran.
        group_best: {day: best discount} for one alert group.
        since: Earliest day to include, or None for the group's first recorded day.

    Returns:
        Best discount per run day, oldest first. None on days with no deal.
    """
    if not group_best:
        return []
    start = max(min(group_best), since) if since else min(group_best)
    return [group_best.get(d) for d in run_days if d >= start]


def load_user_patience(db, uids) -> dict[str, str]:
    snaps = db.get_all([db.collection("users").document(uid) for uid in set(uids)])
    return {s.id: (s.to_dict() or {}).get("giftcardPatience", "manual") if s.exists else "manual" for s in snaps}


def effective_trigger(alert_data: dict, patience: str) -> float:
    """
    Get the discount an alert fires at, using only fields already on the alert.

    Args:
        alert_data: The alert document.
        patience: The user's patience setting.

    Returns:
        The optimized trigger if one is active, else the manual minDiscountPercent.
    """
    if patience in PATIENCE_DAYS and alert_data.get("autoStatus") == "active" and alert_data.get("computedTrigger") is not None:
        return float(alert_data["computedTrigger"])
    return float(alert_data.get("minDiscountPercent", 0.0))


def alert_group_key(alert_data: dict, url_to_brand: dict[str, str]):
    """
    Get the key that groups alerts tracking the same brand, card values and sites.

    Args:
        alert_data: The alert document.
        url_to_brand: {normalized URL: brandKey} from the catalog.

    Returns:
        (brandKey, min value, max value, sorted platforms), or None unless the
        enabled URLs map to exactly one brand.
    """
    toggles = alert_data.get("platforms", {})
    enabled = {p: url for p, url in (alert_data.get("urls") or {}).items()
               if url and toggles.get(p, {}).get("active", True)}
    brands = {url_to_brand.get(normalize_url(url)) for url in enabled.values()}
    if len(brands) != 1 or None in brands:
        return None
    return (brands.pop(), float(alert_data.get("minCardValue", 0)),
            float(alert_data.get("maxCardValue", 999999)), tuple(sorted(enabled)))


# One query for all groups: daily best per group (gid >= 0) plus the days the scraper ran (gid = -1)
HISTORY_SQL = f"""
WITH listings AS (
  SELECT DATE(run_ts, @tz) AS d, brand, platform, face_value, discount
  FROM `{LISTINGS_TABLE}`
  WHERE run_ts >= @start AND DATE(run_ts, @tz) < @today
)
SELECT -1 AS gid, d, CAST(NULL AS FLOAT64) AS best
FROM listings
GROUP BY d
UNION ALL
SELECT g.gid, l.d,
       MAX(IF(l.face_value BETWEEN g.min_value AND g.max_value, l.discount, NULL)) AS best
FROM listings AS l
JOIN UNNEST(@groups) AS g
  ON l.brand = g.brand AND l.platform IN UNNEST(g.platforms)
GROUP BY g.gid, l.d
"""


def fetch_group_history(client, group_keys: list, today, timeout: float):
    """
    Load every group's daily best discount from BigQuery in one query.

    Args:
        client: BigQuery client.
        group_keys: Keys from alert_group_key.
        today: Today's date in DAY_TZ.
        timeout: Seconds to wait for the query.

    Returns:
        (sorted run days, [{day: best} for each group, in group_keys order]).
    """
    params = [
        bigquery.ScalarQueryParameter("tz", "STRING", DAY_TZ),
        bigquery.ScalarQueryParameter("start", "TIMESTAMP", datetime.now(timezone.utc) - timedelta(days=max(LOOKBACK_DAYS.values()) + 1)),
        bigquery.ScalarQueryParameter("today", "DATE", today),
        bigquery.ArrayQueryParameter("groups", "STRUCT", [
            bigquery.StructQueryParameter(
                None,
                bigquery.ScalarQueryParameter("gid", "INT64", gid),
                bigquery.ScalarQueryParameter("brand", "STRING", brand),
                bigquery.ScalarQueryParameter("min_value", "FLOAT64", lo),
                bigquery.ScalarQueryParameter("max_value", "FLOAT64", hi),
                bigquery.ArrayQueryParameter("platforms", "STRING", list(platforms)),
            )
            for gid, (brand, lo, hi, platforms) in enumerate(group_keys)
        ]),
    ]
    job = client.query(HISTORY_SQL, job_config=bigquery.QueryJobConfig(query_parameters=params))
    run_days, group_best = set(), [{} for _ in group_keys]
    for row in job.result(timeout=timeout):
        if row.gid == -1:
            run_days.add(row.d)
        else:
            group_best[row.gid][row.d] = row.best
    return sorted(run_days), group_best


def claim_full_recompute(db) -> bool:
    """
    Take the once-per-window full recompute slot, so two runs don't both recompute.

    Args:
        db: Firestore client.

    Returns:
        True if this run got the slot.
    """
    ref = db.collection(STATE_DOC[0]).document(STATE_DOC[1])
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def claim(transaction):
        snap = ref.get(transaction=transaction)
        last = snap.to_dict().get("lastRecomputeAt") if snap.exists else None
        if last and now - last < timedelta(hours=RECOMPUTE_INTERVAL_HOURS):
            return False
        transaction.set(ref, {"lastRecomputeAt": now}, merge=True)
        return True

    return claim(db.transaction())


def run_recompute(db, full: bool, deadline: float) -> tuple[dict, dict]:
    """
    Recompute the triggers of non-manual alerts. Never raises.

    Args:
        db: Firestore client.
        full: Recompute every alert. False only does the pending ones.
        deadline: time.monotonic() value to stop by.

    Returns:
        (report, {alert doc path: fields written}).
    """
    started = time.monotonic()
    report = {"mode": "full" if full else "pending", "alerts": 0, "groups": 0, "status_counts": {}, "issues": []}
    written = {}
    try:
        docs = list(db.collection_group("giftcard_alerts").stream())
        patience = load_user_patience(db, [d.reference.parent.parent.id for d in docs])
        targets = []
        for doc in docs:
            p = patience.get(doc.reference.parent.parent.id)
            data = doc.to_dict()
            if p in PATIENCE_DAYS and (full or data.get("autoStatus") in (None, "pending")):
                targets.append((doc, data, p))
        report["alerts"] = len(targets)
        if not targets:
            return report, written

        url_to_brand = load_url_to_brand(db)
        groups, results = defaultdict(list), {}
        for doc, data, p in targets:
            key = alert_group_key(data, url_to_brand)
            if key is None:
                results[doc.id] = {"computedTrigger": None, "episodes": None, "historyDays": None, "autoStatus": "unmapped"}
            else:
                groups[key].append((doc, p))
        report["groups"] = len(groups)

        if groups:
            try:
                today = datetime.now(ZoneInfo(DAY_TZ)).date()
                run_days, group_best = fetch_group_history(
                    bigquery.Client(), list(groups), today, timeout=max(1.0, deadline - time.monotonic()))
                for members, best in zip(groups.values(), group_best):
                    series = {}  # per patience: each uses its own lookback
                    for doc, p in members:
                        if p not in series:
                            series[p] = build_series(run_days, best, since=today - timedelta(days=LOOKBACK_DAYS[p]))
                        results[doc.id] = compute_trigger(series[p], PATIENCE_DAYS[p])
            except Exception as e:
                # Every grouped alert keeps its previous values
                report["issues"].append(f"History query failed: {e}")

        # Batched writes (Firestore allows 500 per batch). An alert edited mid-recompute can
        # get a stale result; the next full pass corrects it.
        to_write = [doc for doc, _, _ in targets if doc.id in results]
        status_counts = Counter()
        for i in range(0, len(to_write), 500):
            if time.monotonic() >= deadline:
                report["issues"].append("Time budget ran out while writing; remaining alerts unchanged")
                break
            batch = db.batch()
            for doc in to_write[i:i + 500]:
                batch.update(doc.reference, {**results[doc.id], "computedAt": firestore.SERVER_TIMESTAMP})
            batch.commit()
            for doc in to_write[i:i + 500]:
                written[doc.reference.path] = results[doc.id]
                status_counts[results[doc.id]["autoStatus"]] += 1
        report["status_counts"] = dict(status_counts)
    except Exception as e:
        report["issues"].append(f"Recompute failed: {e}")
    finally:
        report["seconds"] = round(time.monotonic() - started, 1)
        print(f"[auto_trigger] {report}")
    return report, written
