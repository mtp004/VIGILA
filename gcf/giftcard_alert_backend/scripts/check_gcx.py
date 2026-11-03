"""Check the GCX parser against live pages without deploying.

Loads the saved GCX session from Firestore (read-only; never saves it back), opens
each URL in a local headless browser the same way fetch_page does, and reports where
the page landed, how many rows the old and current selectors find, and sample listings.

    python scripts/check_gcx.py [url ...]

Needs: pip install -r requirements.txt && playwright install chromium
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import firebase_admin
from bs4 import BeautifulSoup
from firebase_admin import firestore
from playwright.async_api import async_playwright

from gcx_scraper import load_gcx_session, parse_html_discounts

DEFAULT_URLS = [
    "https://gcx.app/buy-starbucks-gift-cards",
    "https://gcx.app/buy-the-home-depot-gift-cards",
    "https://gcx.app/buy-adidas-gift-cards",
]
OLD_ROW_CLASS = "grouped-listing_listingRow"


async def check(context, url: str) -> None:
    page = await context.new_page()
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(30000)          # same render wait as fetch_page
        html, landed = await page.content(), page.url
    finally:
        await page.close()

    old_rows = BeautifulSoup(html, "html.parser").find_all("div", class_=lambda x: x and OLD_ROW_CLASS in x)
    cards = parse_html_discounts(html)
    print(f"\n{url}")
    print(f"  landed on:    {landed}{'   <-- SIGN-IN REDIRECT' if 'sign_in' in landed else ''}")
    print(f"  old selector: {len(old_rows)} rows")
    print(f"  current:      {len(cards)} listings")
    for c in cards[:3]:
        print(f"    ${c['face_value']:g} for ${c['sale_price']:.2f} ({c['discount_pct']}% off after fee)")


async def main(urls: list[str]) -> None:
    firebase_admin.initialize_app(options={"projectId": os.environ.get("GOOGLE_CLOUD_PROJECT", "vigila-d6c82")})
    session = load_gcx_session(firestore.client())
    print(f"GCX session: {'loaded' if session else 'none, running signed out'}")
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(storage_state=session)
        await asyncio.gather(*(check(context, u) for u in urls))
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:] or DEFAULT_URLS))
