import sys
from bs4 import BeautifulSoup
from playwright.async_api import async_playwright

# LIST SCHEMA:
#     "face_value":   face,
#     "discount_pct": pct,
#     "sale_price":   sale,
#     "savings":      round(face - sale, 2),
GCX_SESSION_DOC = ("app_config", "gcx_session")
 
 
def load_gcx_session(db) -> dict | None:
    """Fetch the saved GCX storage_state dict from Firestore, or None if absent/unset."""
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
    """Keep only gcx.app cookies/localStorage from a storage_state dict."""
    cookies = [c for c in state.get("cookies", []) if "gcx.app" in c.get("domain", "")]
    origins = [o for o in state.get("origins", []) if "gcx.app" in o.get("origin", "")]
    return {"cookies": cookies, "origins": origins}


def save_gcx_session(db, state: dict) -> None:
    """Persist a refreshed GCX storage_state dict back to Firestore."""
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
        
async def fetch_page(url: str, context=None) -> str:
    if context:
        page = await context.new_page()
        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=30000)
            await page.wait_for_timeout(30000)
            html = await page.content()
        finally:
            await page.close()
        return html
    else:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            temp_context = await browser.new_context(
                user_agent=(
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/124.0.0.0 Safari/537.36"
                )
            )
            page = await temp_context.new_page()
            try:
                await page.goto(url, wait_until="domcontentloaded", timeout=30000)
                await page.wait_for_timeout(30000)
                html = await page.content()
            finally:
                await browser.close()
            return html

def is_out_of_stock(html: str) -> bool:
    """GCX shows "Sorry, we're all sold out!" in a _soldOutText_ element when a brand has no listings."""
    soup = BeautifulSoup(html, "html.parser")
    return soup.find(class_=lambda x: x and "_soldOutText_" in x) is not None


def parse_html_discounts(html: str) -> list[dict]:
    """Parse gift card denominations, discounts, and sale prices from GCX HTML."""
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
            # Skip rows if data is corrupt or formatting changes mid-render
            continue

    return sorted(cards, key=lambda c: c["face_value"], reverse=True)