"""Run: python -m pytest test_gcx_scraper.py"""
from gcx_scraper import parse_html_discounts


def row(face, pct, sale, h="15t63"):
    # Shape of GCX's listing rows since the Dec 2026 rebuild (trimmed)
    return (f'<tr class="_row_{h}_37">'
            f'<td class="_td_{h}_30 _colValue_{h}_41"><span class="_value_{h}_73">${face}</span></td>'
            f'<td class="_td_{h}_30 _colDiscount_{h}_45"><span class="_discount_{h}_80">{pct}% OFF</span></td>'
            f'<td class="_td_{h}_30 _colPrice_{h}_49"><div class="_priceStack_{h}_88">'
            f'<span class="_discount_{h}_80 _mobileDiscount_{h}_96">{pct}% OFF</span>'
            f'<span class="_value_{h}_73">${sale}</span><div class="_feeSubtitle_{h}_161">Includes fees</div></div></td>'
            f'<td class="_td_{h}_30 _colAmount_{h}_53"><span class="_stepperValue_{h}_119">1</span></td>'
            f'</tr>')


def test_parses_listing_rows():
    html = ('<table><tr class="_headerRow_15t63_14"><th>Card Value</th></tr>'
            + row("50.00", "8.1", "45.95") + row("1,000.00", "7.53", "924.70", h="zz9") + '</table>')
    cards = parse_html_discounts(html)
    assert [(c["face_value"], c["discount_pct"], c["sale_price"], c["savings"]) for c in cards] == [
        (1000.0, 7.53, 924.7, 75.3),                    # largest face value first; other hashes work too
        (50.0, 8.1, 45.95, 4.05),                       # discount is taken as shown (fees included)
    ]


def test_skips_incomplete_rows():
    broken = '<tr class="_row_15t63_37"><td class="_colValue_15t63_41"><span class="_value_15t63_73">$25</span></td></tr>'
    assert parse_html_discounts(broken) == []
