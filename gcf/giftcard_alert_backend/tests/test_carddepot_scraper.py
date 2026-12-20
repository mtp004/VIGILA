import asyncio

import pytest

from carddepot_scraper import is_out_of_stock
from scraper_orchestrator import scrape_locally

SCRAPE_URLS = [
    "https://carddepot.com/brands/discount-adidas-gift-cards",
    "https://carddepot.com/brands/discount-doordash-gift-cards",
    "https://carddepot.com/brands/discount-lowes-gift-cards",
]

OUT_OF_STOCK_URLS = [
    "https://carddepot.com/brands/discount-asos-gift-cards",
    "https://carddepot.com/brands/discount-sears-gift-cards",
    "https://carddepot.com/brands/discount-sperry-gift-cards",
]

# Saved HTML, trimmed from a real page (Dec 2026): Draft Kings
# The brand's own header card vs. another brand's greyed card in the "other brands" carousel
CARDDEPOT_SOLD_OUT = ('<div class="container brand"><div class="brand-meta"><figure class="card card--disabled">'
                      '<span class="card-label">Out of Stock</span></figure></div></div>')
CARDDEPOT_OTHER_BRAND_SOLD_OUT = ('<div class="container brand"><div class="brand-meta"><figure class="card"></figure></div></div>'
                                  '<div class="swiper-slide slide-card"><a class="brands-item"><figure class="card card--disabled">'
                                  '<span class="card-label">Out of Stock</span></figure></a></div>')


@pytest.mark.carddepot
def test_detects_sold_out_page():
    assert is_out_of_stock(CARDDEPOT_SOLD_OUT)


@pytest.mark.carddepot
def test_other_brand_sold_out_is_ignored():
    assert not is_out_of_stock(CARDDEPOT_OTHER_BRAND_SOLD_OUT)


@pytest.mark.live
@pytest.mark.carddepot
def test_carddepot_scraper():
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
@pytest.mark.carddepot
def test_carddepot_out_of_stock_detection():
    results = asyncio.run(scrape_locally(OUT_OF_STOCK_URLS, None, save_session=False))
    assert any(brand.get("out_of_stock") for brand in results), \
        f"None detected as sold out. Check in a browser that these links really are: {OUT_OF_STOCK_URLS}"
