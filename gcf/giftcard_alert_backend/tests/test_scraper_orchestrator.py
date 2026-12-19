"""Retry rules in scrape_worker, using a fake fetch_page so nothing hits the internet."""
import asyncio

import scraper_orchestrator

CARDCASH_SOLD_OUT = ('<main><div class="css-zb39db"><div class="css-iw8wam">Out of Stock.</div>'
                     '<div>Check out our other great deals!</div></div></main>')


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
