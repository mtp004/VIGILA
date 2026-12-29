"""Retry rules in scrape_worker, using a fake fetch_page so nothing hits the internet."""
import asyncio
import types

import pytest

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


@pytest.mark.parametrize("inventory_ok, expected_sold_out", [(True, True), (False, False)])
def test_cardcash_sold_out_only_counts_if_inventory_loaded(inventory_ok, expected_sold_out):
    # When rate limited, CardCash says "Out of Stock" without ever loading its card list
    class FakePage:
        handler = staticmethod(lambda response: None)
        def on(self, event, handler): self.handler = handler
        async def goto(self, url, **kwargs):
            self.handler(types.SimpleNamespace(ok=inventory_ok, url="https://production-api.cardcash.com/v3/merchants/1/inventory"))
        async def wait_for_timeout(self, ms): pass
        async def content(self): return CARDCASH_SOLD_OUT
        async def close(self): pass

    async def new_page(): return FakePage()
    context = types.SimpleNamespace(new_page=new_page)
    url = "https://www.cardcash.com/buy-gift-cards/x"
    result = asyncio.run(scraper_orchestrator.scrape_worker(context, url, "cardcash", 0, max_attempts=1))
    assert result.get("out_of_stock", False) == expected_sold_out
