import admin_diagnostic


def test_sold_out_counts_as_healthy():
    counts = admin_diagnostic.count_platform_results([
        {"url": "a", "website": "gcx", "discounts": [], "out_of_stock": True},
        {"url": "b", "website": "gcx", "discounts": [{"face_value": 25}]},
        {"url": "c", "website": "gcx", "discounts": []},
    ])
    assert counts["gcx"] == {"success": 2, "failed": 1}
