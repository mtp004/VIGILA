import os
import sys
import asyncio
from typing import NotRequired, TypedDict

try:
    from playwright.async_api import async_playwright
    from playwright_stealth import Stealth
except ImportError:
    print("Missing dependencies. Run:")
    print("  pip install playwright playwright-stealth beautifulsoup4")
    print("  playwright install chromium")
    sys.exit(1)

try:
    from carddepot_scraper import parse_html_discounts as parse_carddepot
    from carddepot_scraper import is_out_of_stock as carddepot_out_of_stock
    from gcx_scraper import parse_html_discounts as parse_gcx, load_gcx_session, save_gcx_session
    from gcx_scraper import is_out_of_stock as gcx_out_of_stock
    from cardcash_scraper import parse_html_discounts as parse_cardcash
    from cardcash_scraper import is_out_of_stock as cardcash_out_of_stock
    from cardcenter_scraper import parse_html_discounts as parse_cardcenter
    from cardcenter_scraper import is_out_of_stock as cardcenter_out_of_stock
except ImportError as e:
    print(f"[-] Module loading error: Ensure scraper scripts are in this directory. Details: {e}")
    sys.exit(1)

# Stealth defaults to "Win32", which contradicts the Linux user agent. Use "MacIntel" on a Mac.
STEALTH = Stealth(navigator_platform_override="Linux x86_64")


class ScrapeResult(TypedDict):
    """Result of scraping one link."""
    url: str
    website: str
    discounts: list[dict]
    out_of_stock: NotRequired[bool]   # only present when sold out


def detect_website(url: str) -> str:
    url_lower = url.lower()
    if "carddepot.com" in url_lower: return "carddepot"
    if "gcx.app" in url_lower:       return "gcx"
    if "cardcash.com" in url_lower:  return "cardcash"
    if "cardcenter.cc" in url_lower: return "cardcenter"
    return "unknown"


# Users can type their own links, so only listing pages on the right site are scraped.
# Ending the prefix past the host blocks look-alikes like gcx.app.evil.com. Same list as the app's form.
ALERT_URL_PREFIXES = {
    "gcx": "https://gcx.app/buy-",
    "cardcash": "https://www.cardcash.com/buy-gift-cards/",
    "carddepot": "https://carddepot.com/brands/",
    "cardcenter": "https://cardcenter.cc/shop/gift-cards/",
}


async def fetch_page(url: str, context) -> str:
    """
    Open a link in a new tab and wait 30 seconds for it to render.

    Args:
        url: The page to open.
        context: The Playwright browser context.

    Returns:
        The page's HTML.

    Raises:
        RuntimeError: If CardCash's inventory didn't load. Its page then says "Out of Stock" even when it isn't.
    """
    page = await context.new_page()
    inventory_loaded = []
    page.on("response", lambda r: inventory_loaded.append(r.url) if r.ok and r.url.endswith("/inventory") else None)
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(30000)
        if detect_website(url) == "cardcash" and not inventory_loaded:
            raise RuntimeError("CardCash's inventory didn't load")
        return await page.content()
    finally:
        await page.close()


def allowed_alert_urls(alert_urls) -> dict[str, str]:
    """
    Keep only the alert's links that start with their site's listing prefix.

    Args:
        alert_urls: The alert's {site: link} map, as the user wrote it.

    Returns:
        {site: link} for the links that pass. The rest are dropped.
    """
    if not isinstance(alert_urls, dict):
        return {}
    return {
        site: url.strip()
        for site, url in alert_urls.items()
        if site in ALERT_URL_PREFIXES and isinstance(url, str)
        and url.strip().startswith(ALERT_URL_PREFIXES[site])
    }


async def scrape_worker(context, url: str, website: str, delay: float, max_attempts: int = 3, backoff_timer: int = 60) -> ScrapeResult:
    if website == "unknown":
        return {"url": url, "website": website, "discounts": []}

    await asyncio.sleep(delay)

    for attempt in range(max_attempts):
        try:
            html = await fetch_page(url, context)

            if website == "carddepot":
                discounts = parse_carddepot(html)
            elif website == "gcx":
                discounts = parse_gcx(html)
            elif website == "cardcash":
                discounts = parse_cardcash(html)
            elif website == "cardcenter":
                discounts = parse_cardcenter(html)
            else:
                discounts = []

            if discounts:
                return {"url": url, "website": website, "discounts": discounts}

            # A sold-out brand is a real answer, not a failed load: no retries
            out_of_stock = {"carddepot": carddepot_out_of_stock, "gcx": gcx_out_of_stock,
                            "cardcash": cardcash_out_of_stock, "cardcenter": cardcenter_out_of_stock}.get(website)
            if out_of_stock and out_of_stock(html):
                print(f"[+] Out of stock: [{website.upper()}] {url}")
                return {"url": url, "website": website, "discounts": [], "out_of_stock": True}
        except Exception as e:
            print(f"[-] Attempt {attempt + 1}/{max_attempts} failed for {url}: {e}")

        if attempt < max_attempts - 1:
            await asyncio.sleep(backoff_timer)

    return {"url": url, "website": website, "discounts": []}


async def scrape_locally(url_list: list[str], db=None, save_session: bool = True) -> list[ScrapeResult]:
    """
    Scrape links in this process, without the remote worker.

    Args:
        url_list: GCX, CardCash, CardDepot or CardCenter listing links.
        db: Firestore client used to load the GCX session. None scrapes signed out.
        save_session: Write the refreshed GCX session back to Firestore. Pass False in tests and the scrape worker.

    Returns:
        One result per link, in the order they finish.
    """
    pre_parsed_tasks = [{"url": url, "website": detect_website(url)} for url in url_list]
    results = []

    gcx_session = load_gcx_session(db)
    if gcx_session:
        print("[*] Loaded GCX session from Firestore.")

    async with STEALTH.use_async(async_playwright()) as p:
        browser = await p.chromium.launch(headless=True)
        # CardDepot's Cloudflare blocks the default "HeadlessChrome" user agent.
        # Stealth replaces it with a normal one matching the real Chromium version.
        context = await browser.new_context(storage_state=gcx_session)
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


# The scrape worker takes half the brands. Unset = scrape everything here.
SCRAPE_WORKER_URL = os.environ.get("SCRAPE_WORKER_URL", "").rstrip("/")
SCRAPE_WORKER_TIMEOUT = 560  # seconds; the function itself times out at 540s


def split_by_brand(url_list: list[str], db) -> tuple[list[str], list[str]]:
    """
    Split the links between this process and the scrape worker.

    Each brand's links stay on one side, and the two sides are kept as even as possible.
    Links that aren't in the catalog are placed one by one.

    Args:
        url_list: Links to scrape.
        db: Firestore client, used to load the catalog.

    Returns:
        (local_urls, worker_urls). worker_urls is empty if the worker isn't set up.
    """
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


def _call_worker(urls: list[str]) -> list[ScrapeResult]:
    """
    Send links to the scrape worker with a Google-signed ID token.

    Only allowed service accounts get through.

    Args:
        urls: Links to scrape.

    Returns:
        The worker's results.

    Raises:
        Any error from the request, or an HTTP error status.
    """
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


async def scrape_via_worker(urls: list[str]) -> list[ScrapeResult]:
    """
    Scrape links on the remote worker.

    Args:
        urls: Links to scrape.

    Returns:
        The same result shape as scrape_locally. Links the worker didn't return, or all
        of them if it failed, come back with no discounts, like a failed local scrape.
    """
    try:
        results = await asyncio.to_thread(_call_worker, urls)
        print(f"[+] Worker returned {len(results)} results")
        returned = {r["url"] for r in results}
        return results + [{"url": u, "website": detect_website(u), "discounts": []} for u in urls if u not in returned]
    except Exception as e:
        print(f"[-] Scrape worker call failed: {e}")
        return [{"url": u, "website": detect_website(u), "discounts": []} for u in urls]


async def run_orchestrator(url_list: list[str], db=None) -> list[ScrapeResult]:
    local_urls, worker_urls = split_by_brand(url_list, db)
    if not worker_urls:
        return await scrape_locally(local_urls, db)

    worker_task = asyncio.ensure_future(scrape_via_worker(worker_urls))
    results = await scrape_locally(local_urls, db)
    results.extend(await worker_task)
    return results