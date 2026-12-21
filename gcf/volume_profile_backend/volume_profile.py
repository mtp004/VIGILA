import calendar
import datetime
import pytz
import yfinance as yf
import pandas_market_calendars as mcal
from firebase_admin import firestore
from firebase_db import get_db

ny_tz = pytz.timezone('America/New_York')
nyse = mcal.get_calendar('NYSE')

MAX_QUARTERS_TO_KEEP = 2               # quarters subcollection: keep only the N most recent docs
NUM_BINS = 200                        # price bins spanning the initial reference range
VALUE_AREA_PCT = 0.70                 # standard 70% value area
MIN_TRADING_DAYS_FOR_CURRENT_QUARTER = 20
INTRADAY_INTERVAL = "1h"

# volume_profile_cache/{symbol}                      <- lastPrice/updatedAt fields, set in main.py
# volume_profile_cache/{symbol}/quarters/{YYYY-Qn}    <- cumulative quarter-base histogram
CACHE_ROOT = "volume_profile_cache"


def _symbol_doc(symbol):
    return get_db().collection(CACHE_ROOT).document(symbol)


def _quarter_doc(symbol, year, quarter):
    return _symbol_doc(symbol).collection("quarters").document(f"{year}-Q{quarter}")


def _prune_old_quarters(symbol, keep=MAX_QUARTERS_TO_KEEP):
    quarters_ref = _symbol_doc(symbol).collection("quarters")
    doc_ids = sorted((doc.id for doc in quarters_ref.list_documents()), reverse=True)

    for stale_id in doc_ids[keep:]:
        quarters_ref.document(stale_id).delete()
        print(f"[{symbol}] Pruned stale quarter cache {stale_id}")


def _serialize_bins(bins):
    return {f"{k:.2f}": v for k, v in bins.items()}


def _deserialize_bins(raw_bins):
    return {float(k): v for k, v in raw_bins.items()}


def _bin_index(price, bin_width):
    """
    Map a price to its bin.

    Args:
        price: The price.
        bin_width: Dollars per bin.

    Returns:
        The bin's integer index.
    """
    return round(float(price) / bin_width)


def fetch_today_bars(symbols):
    """
    Download today's intraday bars for every symbol in one yfinance call.

    Args:
        symbols: Symbols to download.

    Returns:
        The batched download, grouped by ticker, or None on failure.
    """
    today = datetime.datetime.now(ny_tz).date()
    end = today + datetime.timedelta(days=1)
    try:
        return yf.download(
            list(symbols), start=today, end=end,
            interval=INTRADAY_INTERVAL, prepost=True,
            group_by='ticker', threads=True, progress=False,
        )
    except Exception as e:
        print(f"Failed to batch-download today's bars: {e}")
        return None


def _extract_symbol_bars(batched_bars, symbol):
    """
    Take one symbol's bars out of a batched download.

    Args:
        batched_bars: A group_by='ticker' download, or None.
        symbol: The symbol.

    Returns:
        The symbol's OHLCV rows, or None if it has none.
    """
    if batched_bars is None:
        return None
    try:
        bars = batched_bars[symbol].dropna(subset=["High", "Low", "Close", "Volume"])
    except (KeyError, TypeError):
        return None
    return bars if not bars.empty else None


def _download_range(symbol, start_date, end_date):
    """
    Download hourly bars, pre and post market included, for one symbol.

    Args:
        symbol: The symbol.
        start_date: First day.
        end_date: Last day, included.

    Returns:
        The bars, or None on failure.
    """
    end = end_date + datetime.timedelta(days=1)
    try:
        bars = yf.download(
            symbol, start=start_date, end=end,
            interval=INTRADAY_INTERVAL, 
            prepost=True, progress=False,
            multi_level_index=False,
        )
        if bars is None or bars.empty:
            return bars
        return bars.dropna(subset=["High", "Low", "Close", "Volume"])
    except Exception as e:
        print(f"[{symbol}] Failed to download bars for {start_date}..{end_date}: {e}")
        return None


def _bin_bars(bars, bin_width):
    """
    Spread each bar's volume evenly across the price bins between its low and high.

    Args:
        bars: OHLCV rows.
        bin_width: Dollars per bin.

    Returns:
        {"YYYY-MM-DD": {bin price: volume}}.
    """
    highs = bars["High"].to_numpy().flatten()
    lows = bars["Low"].to_numpy().flatten()
    vols = bars["Volume"].to_numpy().flatten()
    bar_dates = bars.index.date

    shards_by_day = {}
    for high, low, vol, bar_date in zip(highs, lows, vols, bar_dates):
        if vol <= 0:
            continue

        lo_idx = _bin_index(low, bin_width)
        hi_idx = _bin_index(high, bin_width)
        if hi_idx < lo_idx:
            lo_idx, hi_idx = hi_idx, lo_idx

        day_shard = shards_by_day.setdefault(bar_date.strftime("%Y-%m-%d"), {})
        num_touched = hi_idx - lo_idx + 1
        vol_per_bin = float(vol) / num_touched
        for idx in range(lo_idx, hi_idx + 1):
            bin_key = round(idx * bin_width, 2)
            day_shard[bin_key] = day_shard.get(bin_key, 0) + vol_per_bin

    return shards_by_day


def _merge_shards(shards):
    merged = {}
    for shard in shards:
        if not shard:
            continue
        for bin_key, vol in shard.items():
            merged[bin_key] = merged.get(bin_key, 0) + vol
    return merged


def _save_quarter_base(doc_ref, bins, bin_width, covered_through):
    doc_ref.set({
        "bins": _serialize_bins(bins),
        "binWidth": bin_width,
        "coveredThroughDate": covered_through,
        "cachedAt": firestore.SERVER_TIMESTAMP,
    })


def _quarter_of(date):
    return (date.month - 1) // 3 + 1


def _trading_days_in_quarter(year, quarter, before_date=None):
    first_month = 3 * (quarter - 1) + 1
    last_month = first_month + 2
    start = datetime.date(year, first_month, 1)
    end = datetime.date(year, last_month, calendar.monthrange(year, last_month)[1])
    days = list(nyse.schedule(start_date=start, end_date=end).index.date)
    return [d for d in days if before_date is None or d < before_date]


def _prev_quarter(year, quarter):
    return (year - 1, 4) if quarter == 1 else (year, quarter - 1)


def _get_or_build_quarter_base(symbol, year, quarter, days_so_far):
    """
    Get a quarter's cached volume profile, built or extended up to the last closed day.

    New days are binned on the stored bin_width.

    Args:
        symbol: The symbol.
        year: The quarter's year.
        quarter: 1-4.
        days_so_far: The quarter's closed trading days.

    Returns:
        (merged histogram, bin_width), or (None, None) if there isn't enough data.
    """
    doc_ref = _quarter_doc(symbol, year, quarter)
    doc = doc_ref.get()

    if not doc.exists:
        init_days = days_so_far[:MIN_TRADING_DAYS_FOR_CURRENT_QUARTER]
        if len(init_days) < MIN_TRADING_DAYS_FOR_CURRENT_QUARTER:
            return None, None

        bars = _download_range(symbol, init_days[0], init_days[-1])
        if bars is None or bars.empty:
            print(f"[{symbol}] No bars available to build initial base for {year}-Q{quarter}")
            return None, None

        bin_width = max(0.01, round(float(bars["High"].max() - bars["Low"].min()) / NUM_BINS, 2))

        shards_by_day = _bin_bars(bars, bin_width)

        base_bins = _merge_shards(shards_by_day.values())
        covered_through = init_days[-1].strftime("%Y-%m-%d")
        _save_quarter_base(doc_ref, base_bins, bin_width, covered_through)
        _prune_old_quarters(symbol)
    else:
        data = doc.to_dict()
        base_bins = _deserialize_bins(data.get("bins", {}))
        bin_width = data.get("binWidth")
        covered_through = data.get("coveredThroughDate")

    if not days_so_far:
        return base_bins, bin_width

    latest_closed_str = days_so_far[-1].strftime("%Y-%m-%d")
    if covered_through != latest_closed_str:
        missing_days = [d for d in days_so_far if d.strftime("%Y-%m-%d") > covered_through]
        if missing_days:
            bars = _download_range(symbol, missing_days[0], missing_days[-1])
            if bars is not None and not bars.empty:
                shards_by_day = _bin_bars(bars, bin_width)
                base_bins = _merge_shards([base_bins] + list(shards_by_day.values()))
            else:
                print(f"[{symbol}] No bars returned for missing days {missing_days[0]}..{missing_days[-1]}")

        covered_through = latest_closed_str
        _save_quarter_base(doc_ref, base_bins, bin_width, covered_through)

    return base_bins, bin_width


def _shard_from_bars(bars, date, bin_width):
    """
    Bin one day's already-downloaded bars on the cached bin_width.

    Args:
        bars: That day's OHLCV rows, or None.
        date: The day.
        bin_width: Dollars per bin.

    Returns:
        (that day's {bin price: volume}, last price), or (None, None) with no bars.
    """
    if bars is None or bars.empty:
        return None, None

    closes = bars["Close"].to_numpy().flatten()
    if len(closes) == 0:
        return None, None
    last_price = float(closes[-1])

    shards_by_day = _bin_bars(bars, bin_width)
    return shards_by_day.get(date.strftime("%Y-%m-%d")), last_price


def _compute_poc_and_value_area(hist, value_area_pct=VALUE_AREA_PCT):
    bins = sorted(hist.keys())
    poc_idx, poc = max(enumerate(bins), key=lambda iv: hist[iv[1]])
    target = sum(hist.values()) * value_area_pct

    included = {poc_idx}
    acc = hist[poc]
    lo, hi = poc_idx - 1, poc_idx + 1

    while acc < target and (lo >= 0 or hi < len(bins)):
        vol_lo = hist[bins[lo]] if lo >= 0 else -1
        vol_hi = hist[bins[hi]] if hi < len(bins) else -1
        if vol_hi >= vol_lo:
            included.add(hi)
            acc += hist[bins[hi]]
            hi += 1
        else:
            included.add(lo)
            acc += hist[bins[lo]]
            lo -= 1

    return {"poc": poc, "val": bins[min(included)], "vah": bins[max(included)]}


def build_volume_profile_and_price(symbol, today_bars=None):
    """
    Build the symbol's reference volume profile and get its current price.

    Args:
        symbol: The symbol.
        today_bars: The batched fetch_today_bars() download, or None to skip today.

    Returns:
        ({poc, val, vah}, current price), or None if there isn't enough data.
    """
    today = datetime.datetime.now(ny_tz).date()
    this_quarter = _quarter_of(today)
    this_quarter_days = _trading_days_in_quarter(today.year, this_quarter, before_date=today)
    symbol_today_bars = _extract_symbol_bars(today_bars, symbol)

    if len(this_quarter_days) >= MIN_TRADING_DAYS_FOR_CURRENT_QUARTER:
        base, bin_width = _get_or_build_quarter_base(symbol, today.year, this_quarter, this_quarter_days)
        if base is None:
            return None
        today_shard, current_price = _shard_from_bars(symbol_today_bars, today, bin_width)
        merged = _merge_shards([base, today_shard])
    else:
        py, pq = _prev_quarter(today.year, this_quarter)
        merged, bin_width = _get_or_build_quarter_base(symbol, py, pq, _trading_days_in_quarter(py, pq))
        if merged is None:
            return None
        # Today's price is still needed, but not merged into last quarter's profile
        _, current_price = _shard_from_bars(symbol_today_bars, today, bin_width)

    if not merged:
        print(f"[{symbol}] No volume profile data available")
        return None

    return _compute_poc_and_value_area(merged), current_price