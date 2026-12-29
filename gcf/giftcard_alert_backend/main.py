import time
import uuid
import asyncio
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException, Response
from firebase_admin import firestore, auth
from firebase_db import get_db, commit_in_chunks
from scraper_orchestrator import run_orchestrator, detect_website, allowed_alert_urls
from admin_diagnostic import count_platform_results, alert_admin_on_failure
from giftcard_catalog import load_url_to_brand
from listing_history import build_listing_rows, write_listing_rows
import auto_trigger
from gmail import email_configured, send_html_email
import traceback


app = FastAPI()


def send_giftcard_email(to_email: str, alert_reports: list[dict]) -> bool:
    if not to_email or not email_configured():
        return False
        
    unique_brands = sorted(list(set(report["brand"] for report in alert_reports)))
    brands_string = ", ".join(unique_brands)
    subject = f"Vigila Giftcard Alert: {brands_string}"
    
    html_snippets = []
    for report in alert_reports:
        brand_header = f"<h3>{report['brand'].upper()} (Target: {report['min_discount']}%, Limits: ${report['min_val']} - ${report['max_val']})</h3>"
        html_snippets.append(brand_header)
        
        for site, cards_list in report["platform_groups"].items():
            url = report.get("urls", {}).get(site, "")
            site_label = f"<a href='{url}'>{site}</a>" if url else site
            platform_html = f"<p style='margin-bottom: 5px; margin-left: 20px;'><b>{site_label}:</b></p>"
            platform_html += "<ul style='margin-top: 5px; margin-left: 40px;'>"
            for c in cards_list:
                platform_html += f"<li>${c['face_value']} GC for <b>${c['sale_price']}</b> ({c['discount_pct']}% OFF)</li>"
            platform_html += "</ul>"
            html_snippets.append(platform_html)
            
    html_body = "".join(html_snippets)
    html_body += "<br><p>Happy Savings,<br>Vigila Team</p>"
    
    try:
        send_html_email(to_email, subject, html_body)
        return True
    except Exception as e:
        print(f"SMTP error: {e}")
        return False


async def recompute_auto_triggers(run_started: float) -> tuple[dict, dict]:
    """
    Recompute the optimized triggers before the alert check. Never raises.

    It gets its own time budget, so a slow recompute can't eat the alert check's time.

    Args:
        run_started: time.monotonic() when the run began.

    Returns:
        (report, {alert doc path: fields written}).
    """
    now = time.monotonic()
    deadline = min(now + auto_trigger.RECOMPUTE_MAX_SECONDS, run_started + auto_trigger.RUN_DEADLINE_SECONDS)
    if deadline - now < auto_trigger.MIN_RECOMPUTE_SECONDS:
        return {"mode": "skipped", "issues": [f"Skipped: run already took {round(now - run_started)}s"]}, {}
    try:
        db = get_db()
        full = await asyncio.to_thread(auto_trigger.claim_full_recompute, db)
        return await asyncio.wait_for(
            asyncio.to_thread(auto_trigger.run_recompute, db, full, deadline),
            timeout=deadline - time.monotonic() + 5,
        )
    except Exception as e:
        return {"mode": "aborted", "issues": [f"Recompute aborted: {e!r}"]}, {}


DEFAULT_GIFTCARD_ALERT_LIMIT = 15


def load_giftcard_alert_limit(db) -> int:
    """
    Read how many alerts each user may have, the same number the app shows.

    Args:
        db: Firestore client.

    Returns:
        app_config/limits.giftcardAlerts, or DEFAULT_GIFTCARD_ALERT_LIMIT if it's missing.
    """
    try:
        value = (db.collection("app_config").document("limits").get().to_dict() or {}).get("giftcardAlerts")
        if isinstance(value, int) and value > 0:
            return value
    except Exception as e:
        print(f"[limits] Failed to read app_config/limits: {e}")
    return DEFAULT_GIFTCARD_ALERT_LIMIT


def created_at(alert: dict) -> datetime:
    """
    Sort key for an alert by creation time.

    Args:
        alert: The alert document.

    Returns:
        Its createdAt, or the latest possible time if it isn't a timestamp, so it sorts last.
    """
    value = alert.get("createdAt")
    return value if isinstance(value, datetime) else datetime.max.replace(tzinfo=timezone.utc)

PAUSED_SITES = {"carddepot", "cardcash"}


def urls_to_scrape(brand_user_alerts: dict) -> list[str]:
    """
    Collect the links this run should scrape, without duplicates.

    Args:
        brand_user_alerts: {brand: {user id: {alert id: alert data}}}.

    Returns:
        The links on sites the alert has turned on and that aren't paused.
    """
    return list({
        url
        for users_dict in brand_user_alerts.values()
        for alerts_map in users_dict.values()
        for alert_data in alerts_map.values()
        for url in alert_data.get("urls", {}).values()
        if url and detect_website(url) not in PAUSED_SITES
        and alert_data.get("platforms", {}).get(detect_website(url), {}).get("active", True)
    })


@app.post("/run-giftcard-alerts")
async def trigger_giftcard_alerts():
    try:
        print("--- STARTING GIFT CARD ALERT RUN ---")
        db = get_db()
        run_started = time.monotonic()
        run_id = str(uuid.uuid4())
        run_ts = datetime.now(timezone.utc)
        alerts_query = db.collection_group("giftcard_alerts").stream()
        alert_limit = load_giftcard_alert_limit(db)

        # Active alerts per user, oldest first
        user_alerts = {}
        for doc in alerts_query:
            data = doc.to_dict()

            if not data.get("isActive", True):
                continue

            brand = data.get("brand", "")
            if not brand or not isinstance(brand, str):
                continue

            user_ref = doc.reference.parent.parent
            if not user_ref:
                continue

            # Users write their own links, so only listing pages on the four sites get scraped
            data["urls"] = allowed_alert_urls(data.get("urls"))
            if not data["urls"]:
                print(f"[SKIP] Alert {doc.id} has no allowed links")
                continue

            user_alerts.setdefault(user_ref.id, []).append((doc.id, data))

        brand_user_alerts = {}
        for uid, alerts in user_alerts.items():
            # The limit is only enforced in the app, so cap what gets scraped here too
            alerts.sort(key=lambda a: created_at(a[1]))
            if len(alerts) > alert_limit:
                print(f"[LIMIT] User {uid} has {len(alerts)} active alerts; checking the oldest {alert_limit}")
            for alert_id, data in alerts[:alert_limit]:
                brand_user_alerts.setdefault(data["brand"], {}).setdefault(uid, {})[alert_id] = data

        if not brand_user_alerts:
            print("No active alerts.")
            return {"status": "success", "message": "No active alerts to process."}

        all_urls = urls_to_scrape(brand_user_alerts)

        scraped_results = await run_orchestrator(all_urls, db)

        # Record listing history; failures here must never block alerts
        try:
            rows = build_listing_rows(scraped_results, load_url_to_brand(db), run_id, run_ts)
            bq_error = write_listing_rows(rows)
        except Exception as e:
            print(f"[bigquery] Failed to build listing rows: {e}")
            bq_error = {"message": str(e), "row_count": 0}

        platform_results = count_platform_results(scraped_results)
        url_results = {}
        for res in scraped_results:
            url_results[res["url"]] = {"website": res["website"], "discounts": res["discounts"],
                                       "failed": not res["discounts"] and not res.get("out_of_stock")}
            print(f"[SCRAPED] {res['website']}: {len(res['discounts'])} cards, {res['url']}")

        # If patience can't be read, alerts fall back to manual triggers
        try:
            user_patience = auto_trigger.load_user_patience(db, {uid for users in brand_user_alerts.values() for uid in users})
        except Exception as e:
            print(f"[auto_trigger] Failed to load user patience: {e}")
            user_patience = {}

        # Recompute before the alert check so new triggers apply this run, and copy
        # what it wrote into the alerts loaded at the start of the run
        auto_trigger_report, recomputed = await recompute_auto_triggers(run_started)
        for users_dict in brand_user_alerts.values():
            for uid, alerts_map in users_dict.items():
                for alert_id, alert_data in alerts_map.items():
                    alert_data.update(recomputed.get(f"users/{uid}/giftcard_alerts/{alert_id}", {}))

        emails_to_send = {}
        alert_updates = []

        for brand, users_dict in brand_user_alerts.items():
            for uid, alerts_map in users_dict.items():
                for alert_id, alert_data in alerts_map.items():
                    min_discount = auto_trigger.effective_trigger(alert_data, user_patience.get(uid, "manual"))
                    min_val = float(alert_data.get("minCardValue", 0))
                    max_val = float(alert_data.get("maxCardValue", 999999))
                    platforms_toggle = alert_data.get("platforms", {})

                    previously_satisfied = set(alert_data.get("satisfied_by", []))

                    triggered_cards = []
                    # Paused sites and failed scrapes keep their last result
                    unchecked_sites = PAUSED_SITES | {site for site, url in alert_data.get("urls", {}).items()
                                                      if url_results.get(url, {}).get("failed")}
                    satisfied_platforms = previously_satisfied & unchecked_sites

                    highest_discounts_this_alert = {}
                    for platform_name, url in alert_data.get("urls", {}).items():
                        if not url or url not in url_results:
                            continue
                        result = url_results[url]
                        website = result["website"]
                        is_allowed = platforms_toggle.get(website, {}).get("active", True)
                        if not is_allowed:
                            continue
                        for card in result["discounts"]:
                            face = float(card.get("face_value", 0))
                            pct = float(card.get("discount_pct", 0))

                            if website not in highest_discounts_this_alert or pct > highest_discounts_this_alert[website]:
                                highest_discounts_this_alert[website] = pct
                            if pct >= min_discount and min_val <= face <= max_val:
                                triggered_cards.append({**card, "website": website})
                                satisfied_platforms.add(website)
                                

                    update_payload = {
                        "lastCheckedAt": firestore.SERVER_TIMESTAMP,
                        "satisfied_by": list(satisfied_platforms)
                    }
                    for platform_name, url in alert_data.get("urls", {}).items():
                        if not url or platform_name in unchecked_sites:
                            continue
                        website = platform_name
                        update_payload[f"platforms.{website}.highest_discount"] = highest_discounts_this_alert.get(website)
                    doc_ref = db.collection("users").document(uid).collection("giftcard_alerts").document(alert_id)
                    alert_updates.append((doc_ref, update_payload))

                    newly_satisfied = satisfied_platforms - previously_satisfied
                    newly_triggered_cards = [c for c in triggered_cards if c["website"] in newly_satisfied]

                    if newly_triggered_cards:
                        print(f"[MATCH] {brand} alert {alert_id}: {len(newly_triggered_cards)} new cards on {sorted(newly_satisfied)}")
                        newly_triggered_cards.sort(key=lambda x: x["discount_pct"], reverse=True)
                        
                        if uid not in emails_to_send:
                            emails_to_send[uid] = []
                            
                        platform_groups = {}
                        for c in newly_triggered_cards[:10]:
                            site = c['website']
                            if site not in platform_groups:
                                platform_groups[site] = []
                            platform_groups[site].append(c)
                            
                        report_metadata = {
                            "brand": brand,
                            "min_discount": min_discount,
                            "min_val": min_val,
                            "max_val": max_val,
                            "platform_groups": platform_groups,
                            "urls": alert_data.get("urls", {}),
                        }
                        
                        emails_to_send[uid].append(report_metadata)

        commit_in_chunks(db, alert_updates)

        users_emailed = 0
        for uid, alert_reports in emails_to_send.items():
            try:
                user_record = auth.get_user(uid)
                if not user_record.email_verified:
                    print(f"[SKIP] Not emailing user {uid}: email not verified")
                    continue
                if send_giftcard_email(user_record.email, alert_reports):
                    users_emailed += 1
            except Exception as e:
                print(f"Failed to fetch or email user {uid}: {e}")

        print(f"--- RUN FINISHED: checked {len(alert_updates)} alerts, emailed {users_emailed} users ---")
        alert_admin_on_failure(db, platform_results, bq_error, auto_trigger_report)
        return {
            "status": "success",
            "brands_checked": len(brand_user_alerts),
            "users_emailed": users_emailed
        }

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/_health")
def health_check():
    return Response(status_code=200)