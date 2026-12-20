import asyncio

import pytest

from cardcash_scraper import is_out_of_stock
from scraper_orchestrator import scrape_locally

SCRAPE_URLS = [
    "https://www.cardcash.com/buy-gift-cards/discount-adidas-cards/",
    "https://www.cardcash.com/buy-gift-cards/discount-nike-cards/",
]

OUT_OF_STOCK_URLS = [
    "https://www.cardcash.com/buy-gift-cards/discount-ugg-cards/",
    "https://www.cardcash.com/buy-gift-cards/discount-xbox-game-pass-ultimate-3-month-membership-cards/",
]

# Saved HTML, trimmed from a real page (Dec 2026): American Girl
CARDCASH_SOLD_OUT = ('<main><div class="css-zb39db"><div class="css-iw8wam">Out of Stock.</div>'
                     '<div>Check out our other great deals!</div></div></main>')
CARDCASH_IN_STOCK = '<main><div class="brand-table-row">$25.00 4.5% off</div></main>'


@pytest.mark.cardcash
def test_detects_sold_out_page():
    assert is_out_of_stock(CARDCASH_SOLD_OUT)


@pytest.mark.cardcash
def test_in_stock_page_is_not_sold_out():
    assert not is_out_of_stock(CARDCASH_IN_STOCK)


@pytest.mark.live
@pytest.mark.cardcash
def test_cardcash_scraper():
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
        assert abs(card["discount_pct"] - expected) < 0.1, card


@pytest.mark.live
@pytest.mark.cardcash
def test_cardcash_out_of_stock_detection():
    results = asyncio.run(scrape_locally(OUT_OF_STOCK_URLS, None, save_session=False))
    assert any(brand.get("out_of_stock") for brand in results), \
        f"None detected as sold out. Check in a browser that these links really are: {OUT_OF_STOCK_URLS}"
