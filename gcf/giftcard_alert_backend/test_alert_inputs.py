"""Alert docs are written by users, so the scraper must not trust their links or count."""
from datetime import datetime, timezone

from giftcard_catalog import catalog_urls_only, normalize_url
from scraper_orchestrator import detect_website

CATALOG = {normalize_url(u): u for u in [
    "https://gcx.app/buy-starbucks-gift-cards",
    "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
    "https://carddepot.com/brands/discount-starbucks-gift-cards",
]}


def test_catalog_links_kept_as_catalog_writes_them():
    urls = {"gcx": "HTTPS://GCX.APP/buy-starbucks-gift-cards/?ref=x",
            "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards"}
    assert catalog_urls_only(urls, CATALOG, detect_website) == {
        "gcx": "https://gcx.app/buy-starbucks-gift-cards",
        "cardcash": "https://www.cardcash.com/buy-gift-cards/discount-starbucks-cards/",
    }


def test_links_not_in_catalog_dropped():
    urls = {"gcx": "https://evil.com/?gcx.app",
            "carddepot": "http://169.254.169.254/computeMetadata/v1/",
            "cardcash": "https://www.cardcash.com/account"}
    assert catalog_urls_only(urls, CATALOG, detect_website) == {}


def test_catalog_link_filed_under_wrong_site_dropped():
    urls = {"cardcash": "https://gcx.app/buy-starbucks-gift-cards"}
    assert catalog_urls_only(urls, CATALOG, detect_website) == {}


def test_malformed_urls_ignored():
    assert catalog_urls_only("https://gcx.app/x", CATALOG, detect_website) == {}
    assert catalog_urls_only({"gcx": ["x"], "cardcash": None}, CATALOG, detect_website) == {}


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
