from urllib.parse import urlsplit, urlunsplit

CATALOG_COLLECTION = "giftcard_catalog"


def normalize_url(url: str) -> str:
    """Lowercase, drop query string and fragment, drop trailing slash."""
    parts = urlsplit(url.strip().lower())
    path = parts.path.rstrip("/")
    return urlunsplit((parts.scheme, parts.netloc, path, "", ""))


def load_url_to_brand(db) -> dict[str, str]:
    """Invert giftcard_catalog/{brandKey}.urls into normalizedUrl -> brandKey."""
    url_to_brand = {}
    for doc in db.collection(CATALOG_COLLECTION).stream():
        for url in (doc.to_dict().get("urls") or {}).values():
            if url:
                url_to_brand[normalize_url(url)] = doc.id
    return url_to_brand


def load_catalog_urls(db) -> dict[str, str]:
    """normalizedUrl -> the catalog's own URL, for every site link in giftcard_catalog."""
    catalog_urls = {}
    for doc in db.collection(CATALOG_COLLECTION).stream():
        for url in (doc.to_dict().get("urls") or {}).values():
            if url:
                catalog_urls[normalize_url(url)] = url
    return catalog_urls


def catalog_urls_only(alert_urls, catalog_urls: dict[str, str], detect_website) -> dict[str, str]:
    """Keep only the alert links that are in the catalog, as the catalog writes them.

    Users write their own alert docs, so their links can't be trusted: an unknown link
    is dropped, and a link must belong to the site it's filed under.
    """
    clean = {}
    if not isinstance(alert_urls, dict):
        return clean
    for site, url in alert_urls.items():
        if not isinstance(url, str) or not url:
            continue
        canonical = catalog_urls.get(normalize_url(url))
        if canonical and detect_website(canonical) == site:
            clean[site] = canonical
    return clean
