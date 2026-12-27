import asyncio

import pytest

from cardcenter_scraper import is_out_of_stock, parse_html_discounts
from scraper_orchestrator import scrape_locally

SCRAPE_URLS = [
    "https://cardcenter.cc/shop/gift-cards/adidas",
    "https://cardcenter.cc/shop/gift-cards/nike",
]

OUT_OF_STOCK_URLS = [
    "https://cardcenter.cc/shop/gift-cards/reebok",
    "https://cardcenter.cc/shop/gift-cards/uniqlo",
    "https://cardcenter.cc/shop/gift-cards/jos-a-bank",
]

# Saved HTML, trimmed from real pages (Dec 2026): Crumbl, Home Depot and Reebok
CARDCENTER_IN_STOCK = (
    '<main><ul><li>24/7 human customer support</li></ul><ul>'
    '<li><div><p>$50.00</p><p><span>Save 16%</span><span> · 1 available</span></p></div><p>$42.00</p></li>'
    '<li><div><p>$2,000.00</p><p><span>Save 2.5%</span><span> · 2 available</span></p></div><p>$1,950.00</p></li>'
    '<li><p>Want a specific card value?</p><p>Enter $5 to $500.</p></li></ul></main>')
CARDCENTER_SOLD_OUT = '<main><h1>Reebok Gift Card</h1><h2>This brand is out of stock. Create an alert to hear when it’s back.</h2></main>'


@pytest.mark.cardcenter
def test_reads_listings_and_skips_other_rows():
    cards = parse_html_discounts(CARDCENTER_IN_STOCK)
    assert [(c["face_value"], c["discount_pct"], c["sale_price"]) for c in cards] == [(2000, 2.5, 1950), (50, 16, 42)]


@pytest.mark.cardcenter
def test_detects_sold_out_page():
    assert is_out_of_stock(CARDCENTER_SOLD_OUT)
    assert parse_html_discounts(CARDCENTER_SOLD_OUT) == []


@pytest.mark.cardcenter
def test_in_stock_page_is_not_sold_out():
    assert not is_out_of_stock(CARDCENTER_IN_STOCK)


@pytest.mark.live
@pytest.mark.cardcenter
def test_cardcenter_scraper():
    # No db: only GCX needs a saved login
    results = asyncio.run(scrape_locally(SCRAPE_URLS, None, save_session=False))
    discounts = []
    for brand in results:
        print(f"\nbrand: {brand["url"]}, number of listing: {len(brand["discounts"])}, out of stock: {brand.get("out_of_stock")}\n")
        discounts.extend(brand["discounts"])

    #check that scrapes succeeded
    assert discounts, f"No cards found on any link: {results}"

    #check price aggregate are accurate
    for card in discounts:
        assert 0 < card["sale_price"] <= card["face_value"], card
        expected = (card["face_value"] - card["sale_price"]) / card["face_value"] * 100
        # CardCenter rounds the percent and the cents separately, up to 0.1 apart on a $10 card
        assert abs(card["discount_pct"] - expected) < 0.15, card


@pytest.mark.live
@pytest.mark.cardcenter
def test_cardcenter_out_of_stock_detection():
    results = asyncio.run(scrape_locally(OUT_OF_STOCK_URLS, None, save_session=False))
    assert any(brand.get("out_of_stock") for brand in results), \
        f"None detected as sold out. Check in a browser that these links really are: {OUT_OF_STOCK_URLS}"
