import os
import sys
import json
import asyncio

try:
    from playwright.async_api import async_playwright
except ImportError:
    print("Missing dependencies. Run:")
    print("  pip install playwright beautifulsoup4")
    print("  playwright install chromium")
    sys.exit(1)

try:
    from carddepot_scraper import parse_html_discounts as parse_carddepot, fetch_page
    from carddepot_scraper import is_out_of_stock as carddepot_out_of_stock
    from gcx_scraper import parse_html_discounts as parse_gcx, load_gcx_session, save_gcx_session
    from gcx_scraper import is_out_of_stock as gcx_out_of_stock
    from cardcash_scraper import parse_html_discounts as parse_cardcash
    from cardcash_scraper import is_out_of_stock as cardcash_out_of_stock
except ImportError as e:
    print(f"[-] Module loading error: Ensure scraper scripts are in this directory. Details: {e}")
    sys.exit(1)

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36"
)


# =====================================================================
# 1. PRE-PARSE ANALYSIS LAYER
# =====================================================================
def detect_website(url: str) -> str:
    url_lower = url.lower()
    if "carddepot.com" in url_lower: return "carddepot"
    if "gcx.app" in url_lower:       return "gcx"
    if "cardcash.com" in url_lower:  return "cardcash"
    return "unknown"

# Users type their own links for brands the catalog doesn't have yet, so a link is only
# scraped if it's a listing page on the site it's filed under. The prefix ends past the
# host, so other sites (gcx.app.evil.com, gcx.app@evil.com) can't match, and the path
# keeps the signed-in GCX browser off account pages. The app's form checks the same list.
ALERT_URL_PREFIXES = {
    "gcx": "https://gcx.app/buy-",
    "cardcash": "https://www.cardcash.com/buy-gift-cards/",
    "carddepot": "https://carddepot.com/brands/",
}


def allowed_alert_urls(alert_urls) -> dict[str, str]:
    """The alert's links that start with their site's listing prefix; the rest are dropped."""
    if not isinstance(alert_urls, dict):
        return {}
    return {
        site: url.strip()
        for site, url in alert_urls.items()
        if site in ALERT_URL_PREFIXES and isinstance(url, str)
        and url.strip().startswith(ALERT_URL_PREFIXES[site])
    }


async def scrape_worker(context, url: str, website: str, delay: float, max_attempts: int = 3, backoff_timer: int = 60) -> dict:
    if website == "unknown":
        return {"url": url, "website": website, "discounts": []}
    
    await asyncio.sleep(delay)

    for attempt in range(max_attempts):
        try:
            print(f"[*] Firing async connection for: [{website.upper()}] {url} (attempt {attempt + 1}/{max_attempts})")
            html = await fetch_page(url, context)
            
            if website == "carddepot":
                discounts = parse_carddepot(html)
            elif website == "gcx":
                discounts = parse_gcx(html)
            elif website == "cardcash":
                discounts = parse_cardcash(html)
            else:
                discounts = []

            if discounts:
                print(f"[+] Successfully scraped {len(discounts)} discounts for [{website.upper()}] {url}")
                return {"url": url, "website": website, "discounts": discounts}

            # A sold-out brand is a real answer, not a failed load: no retries
            out_of_stock = {"carddepot": carddepot_out_of_stock, "gcx": gcx_out_of_stock,
                            "cardcash": cardcash_out_of_stock}.get(website)
            if out_of_stock and out_of_stock(html):
                print(f"[+] Out of stock: [{website.upper()}] {url}")
                return {"url": url, "website": website, "discounts": [], "out_of_stock": True}
        except Exception as e:
            print(f"[-] Attempt {attempt + 1}/{max_attempts} failed for {url}: {e}")

        if attempt < max_attempts - 1:
            await asyncio.sleep(backoff_timer)

    return {"url": url, "website": website, "discounts": []}

async def scrape_locally(url_list: list[str], db=None, save_session: bool = True) -> list[dict]:
    """save_session=False reads the GCX session without writing it back, so that only
    one of two parallel scrapers ever updates it."""
    pre_parsed_tasks = [{"url": url, "website": detect_website(url)} for url in url_list]
    results = []

    gcx_session = load_gcx_session(db)
    if gcx_session:
        print("[*] Loaded GCX session from Firestore.")

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        # CardDepot's Cloudflare blocks the default "HeadlessChrome" user agent
        context = await browser.new_context(storage_state=gcx_session, user_agent=USER_AGENT)
        tasks = [
            asyncio.ensure_future(
                scrape_worker(context, task["url"], task["website"], delay=i*3)
            )
            for i, task in enumerate(pre_parsed_tasks)
        ]
        for task in asyncio.as_completed(tasks):
            result = await task
            results.append(result)

        if save_session and (gcx_session is not None or any(t["website"] == "gcx" for t in pre_parsed_tasks)):
            try:
                refreshed_state = await context.storage_state()
                save_gcx_session(db, refreshed_state)
            except Exception as e:
                print(f"[-] Could not capture refreshed GCX session: {e}")

        await browser.close()
    return results


# =====================================================================
# 3. REMOTE WORKER SPLIT (half the brands go to the scrape-worker function)
# =====================================================================
# URL of the giftcard-scrape-worker Cloud Function. Unset = scrape everything here.
SCRAPE_WORKER_URL = os.environ.get("SCRAPE_WORKER_URL", "").rstrip("/")
SCRAPE_WORKER_TIMEOUT = 560  # seconds; the function itself times out at 540s


def split_by_brand(url_list: list[str], db) -> tuple[list[str], list[str]]:
    """Returns (local_urls, worker_urls), as even as possible while keeping each
    brand's URLs together. URLs that aren't in the catalog are placed one by one."""
    if not SCRAPE_WORKER_URL or db is None:
        return list(url_list), []
    try:
        from giftcard_catalog import load_url_to_brand, normalize_url
        url_to_brand = load_url_to_brand(db)
    except Exception as e:
        print(f"[-] Could not load brand catalog, scraping everything locally: {e}")
        return list(url_list), []

    brand_urls, uncataloged = {}, []
    for url in url_list:
        brand = url_to_brand.get(normalize_url(url))
        if brand is None:
            uncataloged.append([url])
        else:
            brand_urls.setdefault(brand, []).append(url)

    # Each group goes to whichever side has fewer URLs so far
    local_urls, worker_urls = [], []
    for group in [brand_urls[b] for b in sorted(brand_urls)] + sorted(uncataloged):
        (worker_urls if len(worker_urls) < len(local_urls) else local_urls).extend(group)
    print(f"[*] Brand split: {len(local_urls)} local URLs, {len(worker_urls)} worker URLs")
    return local_urls, worker_urls


def _call_worker(urls: list[str]) -> list[dict]:
    """Calls the worker with a Google-signed ID token (only allowed service accounts get through)."""
    import requests
    import google.auth.transport.requests
    import google.oauth2.id_token

    token = google.oauth2.id_token.fetch_id_token(google.auth.transport.requests.Request(), SCRAPE_WORKER_URL)
    resp = requests.post(
        SCRAPE_WORKER_URL,
        json={"urls": urls},
        headers={"Authorization": f"Bearer {token}"},
        timeout=SCRAPE_WORKER_TIMEOUT,
    )
    resp.raise_for_status()
    return resp.json()["results"]


async def scrape_via_worker(urls: list[str]) -> list[dict]:
    """Same result shape as scrape_locally. If the worker fails, its URLs come back
    with no discounts, the same as a failed local scrape."""
    try:
        results = await asyncio.to_thread(_call_worker, urls)
        print(f"[+] Worker returned {len(results)} results")
        returned = {r["url"] for r in results}
        return results + [{"url": u, "website": detect_website(u), "discounts": []} for u in urls if u not in returned]
    except Exception as e:
        print(f"[-] Scrape worker call failed: {e}")
        return [{"url": u, "website": detect_website(u), "discounts": []} for u in urls]


async def run_orchestrator(url_list: list[str], db=None) -> list[dict]:
    local_urls, worker_urls = split_by_brand(url_list, db)
    if not worker_urls:
        return await scrape_locally(local_urls, db)

    worker_task = asyncio.ensure_future(scrape_via_worker(worker_urls))
    results = await scrape_locally(local_urls, db)
    results.extend(await worker_task)
    return results
