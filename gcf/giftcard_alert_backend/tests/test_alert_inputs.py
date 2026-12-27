"""Alert docs are written by users, so the scraper must not trust their links or count."""
from datetime import datetime, timezone

from scraper_orchestrator import allowed_alert_urls


def test_listing_links_kept_including_brands_not_in_catalog():
    urls = {"gcx": " https://gcx.app/buy-some-new-brand-gift-cards ",
            "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
            "carddepot": "https://carddepot.com/brands/discount-new-brand-gift-cards",
            "cardcenter": "https://cardcenter.cc/shop/gift-cards/new-brand"}
    assert allowed_alert_urls(urls) == {
        "gcx": "https://gcx.app/buy-some-new-brand-gift-cards",
        "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
        "carddepot": "https://carddepot.com/brands/discount-new-brand-gift-cards",
        "cardcenter": "https://cardcenter.cc/shop/gift-cards/new-brand",
    }


def test_other_sites_dropped():
    urls = {"gcx": "https://evil.com/?gcx.app/buy-",
            "cardcash": "https://www.cardcash.com.evil.com/buy-gift-cards/x",
            "carddepot": "http://169.254.169.254/computeMetadata/v1/",
            "cardcenter": "https://cardcenter.cc.evil.com/shop/gift-cards/x"}
    assert allowed_alert_urls(urls) == {}
    assert allowed_alert_urls({"gcx": "https://gcx.app.evil.com/buy-x"}) == {}
    assert allowed_alert_urls({"gcx": "https://gcx.app@evil.com/buy-x"}) == {}


def test_non_listing_pages_and_plain_http_dropped():
    urls = {"gcx": "https://gcx.app/users/sign_out",
            "cardcash": "https://www.cardcash.com/account",
            "carddepot": "http://carddepot.com/brands/discount-x"}
    assert allowed_alert_urls(urls) == {}


def test_link_filed_under_wrong_site_dropped():
    assert allowed_alert_urls({"cardcash": "https://gcx.app/buy-starbucks-gift-cards"}) == {}
    assert allowed_alert_urls({"unknown": "https://gcx.app/buy-starbucks-gift-cards"}) == {}


def test_malformed_urls_ignored():
    assert allowed_alert_urls("https://gcx.app/buy-x") == {}
    assert allowed_alert_urls({"gcx": ["x"], "cardcash": None}) == {}


def test_importing_main_does_not_start_firebase(monkeypatch):
    import sys
    import firebase_admin

    def fail(*a, **k):
        raise AssertionError("Firebase was set up at import time")
    monkeypatch.setattr(firebase_admin, "initialize_app", fail)
    monkeypatch.delitem(sys.modules, "main", raising=False)
    import main  # noqa: F401


def test_alert_sort_key_handles_bad_created_at():
    from main import created_at
    old = {"createdAt": datetime(2026, 1, 1, tzinfo=timezone.utc)}
    new = {"createdAt": datetime(2026, 6, 1, tzinfo=timezone.utc)}
    alerts = [{"createdAt": "not a date"}, new, {}, old]
    assert sorted(alerts, key=created_at)[:2] == [old, new]


def test_updates_committed_in_batches_of_500():
    import types
    from firebase_db import commit_in_chunks
    batches = []

    class FakeBatch:
        def __init__(self): self.writes = 0
        def update(self, ref, fields): self.writes += 1
        def commit(self): batches.append(self.writes)

    db = types.SimpleNamespace(batch=FakeBatch)
    commit_in_chunks(db, [(i, {}) for i in range(1201)])
    assert batches == [500, 500, 201]
    batches.clear()
    commit_in_chunks(db, [])
    assert batches == []


def test_paused_and_turned_off_sites_not_scraped(monkeypatch):
    import main
    gcx, cardcash, carddepot = "https://gcx.app/buy-x", "https://www.cardcash.com/buy-gift-cards/x", "https://carddepot.com/brands/x"
    urls = {"gcx": gcx, "cardcash": cardcash, "carddepot": carddepot}
    alerts = {"x": {"user1": {"a": {"urls": urls, "platforms": {"cardcash": {"active": False}}}},
                    "user2": {"b": {"urls": urls}}, "user3": {"c": {"urls": {"carddepot": carddepot}}}}}
    monkeypatch.setattr(main, "PAUSED_SITES", {"carddepot"})
    assert sorted(main.urls_to_scrape(alerts)) == sorted([gcx, cardcash])
    monkeypatch.setattr(main, "PAUSED_SITES", set())
    assert sorted(main.urls_to_scrape(alerts)) == sorted([gcx, cardcash, carddepot])
