"""Run: python -m pytest test_out_of_stock.py
Markup trimmed from real pages (Dec 2026): GCX American Airlines, CardDepot Draft Kings,
CardCash American Girl."""
import asyncio

import admin_diagnostic
import cardcash_scraper
import carddepot_scraper
import gcx_scraper
import scraper_orchestrator

GCX_SOLD_OUT = ('<div class="_container_1bl60_1"><p class="_discountText_1bl60_67 _soldOutText_1bl60_76">'
                '<strong>Sorry, we’re all sold out!</strong></p></div>')
GCX_IN_STOCK = '<div class="_container_1bl60_1"><p class="_discountText_1bl60_67">Up to 8% off</p></div>'

# The brand's own header card vs. another brand's greyed card in the "other brands" carousel
CARDDEPOT_SOLD_OUT = ('<div class="container brand"><div class="brand-meta"><figure class="card card--disabled">'
                      '<span class="card-label">Out of Stock</span></figure></div></div>')
CARDDEPOT_OTHER_BRAND_SOLD_OUT = ('<div class="container brand"><div class="brand-meta"><figure class="card"></figure></div></div>'
                                  '<div class="swiper-slide slide-card"><a class="brands-item"><figure class="card card--disabled">'
                                  '<span class="card-label">Out of Stock</span></figure></a></div>')

CARDCASH_SOLD_OUT = ('<main><div class="css-zb39db"><div class="css-iw8wam">Out of Stock.</div>'
                     '<div>Check out our other great deals!</div></div></main>')
CARDCASH_IN_STOCK = '<main><div class="brand-table-row">$25.00 4.5% off</div></main>'


def test_detects_sold_out_pages():
    assert gcx_scraper.is_out_of_stock(GCX_SOLD_OUT)
    assert carddepot_scraper.is_out_of_stock(CARDDEPOT_SOLD_OUT)
    assert cardcash_scraper.is_out_of_stock(CARDCASH_SOLD_OUT)


def test_in_stock_pages_are_not_sold_out():
    assert not gcx_scraper.is_out_of_stock(GCX_IN_STOCK)
    assert not carddepot_scraper.is_out_of_stock(CARDDEPOT_OTHER_BRAND_SOLD_OUT)
    assert not cardcash_scraper.is_out_of_stock(CARDCASH_IN_STOCK)
    assert not gcx_scraper.is_out_of_stock("")             # a blank or broken page is not "sold out"


def run_worker(monkeypatch, html, url):
    calls = []

    async def fake_fetch(u, context=None):
        calls.append(u)
        return html

    async def no_sleep(_):
        return None

    monkeypatch.setattr(scraper_orchestrator, "fetch_page", fake_fetch)
    monkeypatch.setattr(scraper_orchestrator.asyncio, "sleep", no_sleep)
    result = asyncio.run(scraper_orchestrator.scrape_worker(None, url, scraper_orchestrator.detect_website(url), 0))
    return result, calls


def test_sold_out_page_is_not_retried(monkeypatch):
    result, calls = run_worker(monkeypatch, CARDCASH_SOLD_OUT,
                               "https://www.cardcash.com/buy-gift-cards/discount-american-girl-cards/")
    assert result["out_of_stock"] is True and result["discounts"] == []
    assert len(calls) == 1


def test_empty_page_is_still_retried(monkeypatch):
    result, calls = run_worker(monkeypatch, "<html></html>", "https://gcx.app/buy-starbucks-gift-cards")
    assert "out_of_stock" not in result and result["discounts"] == []
    assert len(calls) == 3


def test_sold_out_counts_as_healthy():
    counts = admin_diagnostic.count_platform_results([
        {"url": "a", "website": "gcx", "discounts": [], "out_of_stock": True},
        {"url": "b", "website": "gcx", "discounts": [{"face_value": 25}]},
        {"url": "c", "website": "gcx", "discounts": []},
    ])
    assert counts["gcx"] == {"success": 2, "failed": 1}
