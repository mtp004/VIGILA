"""Alert docs are written by users, so the scraper must not trust their links or count."""
from datetime import datetime, timezone

from scraper_orchestrator import allowed_alert_urls


def test_listing_links_kept_including_brands_not_in_catalog():
    urls = {"gcx": " https://gcx.app/buy-some-new-brand-gift-cards ",
            "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
            "carddepot": "https://carddepot.com/brands/discount-new-brand-gift-cards"}
    assert allowed_alert_urls(urls) == {
        "gcx": "https://gcx.app/buy-some-new-brand-gift-cards",
        "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
        "carddepot": "https://carddepot.com/brands/discount-new-brand-gift-cards",
    }


def test_other_sites_dropped():
    urls = {"gcx": "https://evil.com/?gcx.app/buy-",
            "cardcash": "https://www.cardcash.com.evil.com/buy-gift-cards/x",
            "carddepot": "http://169.254.169.254/computeMetadata/v1/"}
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


def test_alert_sort_key_handles_bad_created_at(monkeypatch):
    import sys, types
    # main.py starts Firebase at import; stub what it touches
    fake_admin = types.ModuleType("firebase_admin")
    fake_admin._apps = {"default": object()}
    fake_admin.initialize_app = lambda *a, **k: None
    fake_admin.firestore = types.SimpleNamespace(client=lambda: None, SERVER_TIMESTAMP=None)
    fake_admin.auth = types.SimpleNamespace()
    monkeypatch.setitem(sys.modules, "firebase_admin", fake_admin)
    monkeypatch.delitem(sys.modules, "main", raising=False)
    import main

    old = {"createdAt": datetime(2026, 1, 1, tzinfo=timezone.utc)}
    new = {"createdAt": datetime(2026, 6, 1, tzinfo=timezone.utc)}
    alerts = [{"createdAt": "not a date"}, new, {}, old]
    assert sorted(alerts, key=main.created_at)[:2] == [old, new]


def test_alert_updates_committed_in_batches_of_500(monkeypatch):
    import sys, types
    fake_admin = types.ModuleType("firebase_admin")
    fake_admin._apps = {"default": object()}
    fake_admin.firestore = types.SimpleNamespace(client=lambda: None, SERVER_TIMESTAMP=None)
    fake_admin.auth = types.SimpleNamespace()
    monkeypatch.setitem(sys.modules, "firebase_admin", fake_admin)
    monkeypatch.delitem(sys.modules, "main", raising=False)
    import main

    batches = []

    class FakeBatch:
        def __init__(self): self.writes = 0
        def update(self, ref, fields): self.writes += 1
        def commit(self): batches.append(self.writes)

    db = types.SimpleNamespace(batch=FakeBatch)
    main.commit_in_chunks(db, [(i, {}) for i in range(1201)])
    assert batches == [500, 500, 201]
    batches.clear()
    main.commit_in_chunks(db, [])
    assert batches == []
