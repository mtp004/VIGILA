"""Tests the worker's request handling. The browser install, Firestore and scraping are
replaced with fakes, so these run in milliseconds; scraping has its own live tests."""
import pytest

import main


class FakeRequest:
    """Stands in for the Flask request; scrape() only calls get_json()."""

    def __init__(self, body):
        self.body = body

    def get_json(self, silent=False):
        return self.body


@pytest.fixture
def scrape_calls(monkeypatch):
    """Replaces the slow parts of main and returns a list of each scrape_locally call."""
    calls = []

    async def fake_scrape_locally(urls, db, save_session=True):
        calls.append({"urls": urls, "save_session": save_session})
        return [{"url": url, "website": "test", "discounts": []} for url in urls]

    monkeypatch.setattr(main, "ensure_browser", lambda: None)
    monkeypatch.setattr(main, "get_db", lambda: None)
    monkeypatch.setattr(main, "scrape_locally", fake_scrape_locally)
    return calls


@pytest.mark.parametrize("body", [
    None,                                      # no JSON body
    {},                                        # no "urls" key
    {"urls": "https://example.com"},           # a string, not a list
    {"urls": ["https://example.com", 5]},      # a list with a number in it
    {"urls": ["https://example.com"] * 101},   # over the 100 URL limit
])
def test_bad_request_is_rejected_without_scraping(scrape_calls, body):
    response, status = main.scrape(FakeRequest(body))
    assert status == 400
    assert "error" in response
    assert scrape_calls == []


def test_100_urls_is_allowed(scrape_calls):
    response = main.scrape(FakeRequest({"urls": ["https://example.com"] * 100}))
    assert len(response["results"]) == 100


def test_never_saves_the_gcx_session(scrape_calls):
    # Only the main scraper may save the GCX login; the worker writing it back
    # could overwrite a fresher one.
    main.scrape(FakeRequest({"urls": ["https://gcx.app/buy-starbucks-gift-cards"]}))
    assert scrape_calls == [{"urls": ["https://gcx.app/buy-starbucks-gift-cards"], "save_session": False}]
