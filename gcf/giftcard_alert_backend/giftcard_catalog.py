from urllib.parse import urlsplit, urlunsplit

CATALOG_COLLECTION = "giftcard_catalog"


def normalize_url(url: str) -> str:
    """
    Normalize a link so the same page always matches.

    Args:
        url: Any link.

    Returns:
        The link lowercased, without its query string, fragment or trailing slash.
    """
    parts = urlsplit(url.strip().lower())
    path = parts.path.rstrip("/")
    return urlunsplit((parts.scheme, parts.netloc, path, "", ""))


def load_url_to_brand(db) -> dict[str, str]:
    """
    Map every catalog link to its brand.

    Args:
        db: Firestore client.

    Returns:
        {normalized URL: brandKey}.
    """
    url_to_brand = {}
    for doc in db.collection(CATALOG_COLLECTION).stream():
        for url in (doc.to_dict().get("urls") or {}).values():
            if url:
                url_to_brand[normalize_url(url)] = doc.id
    return url_to_brand
