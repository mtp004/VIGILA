from bs4 import BeautifulSoup

GCX_SESSION_DOC = ("app_config", "gcx_session")
 
def load_gcx_session(db) -> dict | None:
    """
    Load the saved GCX login from Firestore.

    Args:
        db: Firestore client, or None to skip.

    Returns:
        The Playwright storage_state dict, or None if there isn't one.
    """
    if db is None:
        return None
    try:
        collection, doc_id = GCX_SESSION_DOC
        doc = db.collection(collection).document(doc_id).get()
        if not doc.exists:
            print("[*] No GCX session doc found in Firestore — proceeding unauthenticated.")
            return None
        state = doc.to_dict().get("state")
        if not state:
            print("[*] GCX session doc exists but has no 'state' field — proceeding unauthenticated.")
            return None
        return state
    except Exception as e:
        print(f"[-] Failed to load GCX session from Firestore: {e}")
        return None
 
def _scope_to_gcx(state: dict) -> dict:
    """
    Keep only the gcx.app cookies and localStorage.

    Args:
        state: A Playwright storage_state dict.

    Returns:
        The same dict with only gcx.app entries.
    """
    cookies = [c for c in state.get("cookies", []) if "gcx.app" in c.get("domain", "")]
    origins = [o for o in state.get("origins", []) if "gcx.app" in o.get("origin", "")]
    return {"cookies": cookies, "origins": origins}


def save_gcx_session(db, state: dict) -> None:
    """
    Save a refreshed GCX login back to Firestore.

    Args:
        db: Firestore client, or None to skip.
        state: The browser's storage_state dict.
    """
    if db is None or not state:
        return
    try:
        from firebase_admin import firestore
        scoped_state = _scope_to_gcx(state)

        collection, doc_id = GCX_SESSION_DOC
        db.collection(collection).document(doc_id).set({
            "state": scoped_state,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        })
        print(
            f"[*] Refreshed GCX session saved to Firestore "
            f"({len(scoped_state['cookies'])} cookies, {len(scoped_state['origins'])} origin(s))."
        )
    except Exception as e:
        print(f"[-] Failed to save GCX session to Firestore: {e}")

def is_out_of_stock(html: str) -> bool:
    """
    Check whether a GCX page says the brand is sold out.

    GCX shows "Sorry, we're all sold out!" in a _soldOutText_ element.

    Args:
        html: The page's HTML.

    Returns:
        True if the brand is sold out.
    """
    soup = BeautifulSoup(html, "html.parser")
    return soup.find(class_=lambda x: x and "_soldOutText_" in x) is not None

# Each card: {face_value, discount_pct, sale_price, savings}
def parse_html_discounts(html: str) -> list[dict]:
    """
    Read every listed card from a GCX page.

    Args:
        html: The page's HTML.

    Returns:
        One dict per card {site, face_value, discount_pct, sale_price, savings},
        highest face value first.
    """
    soup = BeautifulSoup(html, "html.parser")
    cards = []

    def cell(row, col_cls, field_cls):
        # CSS-module class names end in random hashes ("_colValue_15t63_41"), so match the stable part
        td = row.find("td", class_=lambda x: x and col_cls in x)
        return td.find(class_=lambda x: x and field_cls in x) if td else None

    def money(text):
        return float(text.replace("$", "").replace(",", "").strip())

    # GCX's Dec 2026 rebuild: one <tr class="_row_..."> per listing with Card Value,
    # Discount and You Pay cells. The discount and price already include GCX's fees.
    rows = soup.find_all("tr", class_=lambda x: x and "_row_" in x)

    for item in rows:
        try:
            face_el = cell(item, "_colValue_", "_value_")
            disc_el = cell(item, "_colDiscount_", "_discount_")
            sale_el = cell(item, "_colPrice_", "_value_")
            if not (face_el and disc_el and sale_el):
                continue

            face = money(face_el.get_text())
            pct = round(float(disc_el.get_text().lower().replace("% off", "").strip()), 2)
            sale = money(sale_el.get_text())

            cards.append({
                "site":         "gcx",
                "face_value":   face,
                "discount_pct": pct,
                "sale_price":   sale,
                "savings":      round(face - sale, 2),
            })
        except (AttributeError, ValueError, IndexError):
            # Skip a row whose layout doesn't match
            continue

    return sorted(cards, key=lambda c: c["face_value"], reverse=True)