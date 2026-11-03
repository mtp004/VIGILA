"""Run: python -m pytest test_gcx_scraper.py"""
from gcx_scraper import GCX_BUYER_PROTECTION_FEE, parse_html_discounts


def row(row_cls, value_cls, discount_cls, face, sale, pct):
    return (f'<div class="{row_cls}"><div class="{value_cls}">${face}</div>'
            f'<div class="{value_cls}">${sale}</div><div class="{discount_cls}">{pct}% OFF</div></div>')


def test_parses_current_and_old_class_names():
    new = row("_listingRow_f01af_17", "_value_f01af_67", "_discount_f01af_98", 250, "237.50", 5)
    old = row("grouped-listing_listingRow__a1", "grouped-listing_value__b2", "grouped-listing_discount__c3", 50, "45.95", 8.1)
    mobile = row("_listingRowMobile_f01af_26", "_value_f01af_67", "_discount_f01af_98", 999, "1.00", 99)
    cards = parse_html_discounts(new + old + mobile)
    assert [(c["face_value"], c["sale_price"], c["discount_pct"]) for c in cards] == [
        (250.0, 237.5, round(5 - GCX_BUYER_PROTECTION_FEE, 2)),
        (50.0, 45.95, round(8.1 - GCX_BUYER_PROTECTION_FEE, 2)),
    ]                                                   # mobile duplicate rows are ignored
