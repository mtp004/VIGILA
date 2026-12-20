import asyncio
from datetime import datetime, timedelta

import firebase_admin
import pytest
from firebase_admin import firestore

from gcx_scraper import is_out_of_stock, load_gcx_session
from scraper_orchestrator import scrape_locally

SCRAPE_URLS = ["https://gcx.app/buy-starbucks-gift-cards",
       "https://gcx.app/buy-adidas-gift-cards",
       "https://gcx.app/buy-nike-gift-cards",
       ]

OUT_OF_STOCK_URLS = ["https://gcx.app/buy-destination-maternity-gift-cards",
                     "https://gcx.app/buy-quiksilver-gift-cards",
                     "https://gcx.app/buy-allsaints-spitalfields-gift-cards",]

# Saved HTML, trimmed from a real page (Dec 2026): American Airlines
GCX_SOLD_OUT = ('<div class="_container_1bl60_1"><p class="_discountText_1bl60_67 _soldOutText_1bl60_76">'
                '<strong>Sorry, we’re all sold out!</strong></p></div>')
GCX_IN_STOCK = '<div class="_container_1bl60_1"><p class="_discountText_1bl60_67">Up to 8% off</p></div>'


@pytest.fixture(scope="module")
def db():
    """Firestore client, only created when a live test asks for it."""
    firebase_admin.initialize_app(options={"projectId": "vigila-d6c82"})
    return firestore.client()


@pytest.mark.gcx
def test_detects_sold_out_page():
    assert is_out_of_stock(GCX_SOLD_OUT)


@pytest.mark.gcx
def test_in_stock_page_is_not_sold_out():
    assert not is_out_of_stock(GCX_IN_STOCK)


@pytest.mark.gcx
def test_blank_page_is_not_sold_out():
    assert not is_out_of_stock("")             # a blank or broken page is not "sold out"


@pytest.mark.live
@pytest.mark.gcx
def test_gcx_scraper(db):
    results = asyncio.run(scrape_locally(SCRAPE_URLS, db, save_session=False))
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
@pytest.mark.gcx
def test_gcx_out_of_stock_detection(db):
    results = asyncio.run(scrape_locally(OUT_OF_STOCK_URLS, db, save_session=False))
    assert any((brand.get("out_of_stock") for brand in results)), f"gcx out of stock detection code failed, pleas double check these links are actually out of stock: {OUT_OF_STOCK_URLS}"

@pytest.mark.auth
@pytest.mark.live
@pytest.mark.gcx
def test_gcx_login_session_have_RememberMe_token(db):
    session = load_gcx_session(db)

    #check session exist
    assert session, "No GCX session saved in Firestore"
    cookie = next((c for c in session["cookies"] if c["name"] == "remember_user_token"), None)

    #check that there is a RememberMe token
    assert cookie, "No remember_user_token cookie"

    #check that RememberMe token is not expiring in one day
    now = datetime.now()
    tomorrow = now + timedelta(days=1)
    assert cookie["expires"] > tomorrow.timestamp(), f"remember_user_token is expiring in one day"
