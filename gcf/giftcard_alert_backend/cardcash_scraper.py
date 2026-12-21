from bs4 import BeautifulSoup

def is_out_of_stock(html: str) -> bool:
    """
    Check whether a CardCash page says the brand is sold out.

    CardCash replaces the listing table with "Out of Stock. Check out our other great deals!".

    Args:
        html: The page's HTML.

    Returns:
        True if the brand is sold out.
    """
    text = BeautifulSoup(html, "html.parser").get_text(" ", strip=True).lower()
    return "out of stock. check out our other great deals" in text

# Each card: {face_value, discount_pct, sale_price, savings}
def parse_html_discounts(html: str) -> list[dict]:
    """
    Read every listed card from a CardCash page.

    Args:
        html: The page's HTML.

    Returns:
        One dict per card {site, face_value, discount_pct, sale_price, savings},
        highest face value first.
    """
    soup = BeautifulSoup(html, "html.parser")
    cards = []
    
    rows = soup.find_all("div", class_=lambda x: x and "brand-table-row" in x)
    
    for item in rows:
        try:
            # The class names are CardCash's generated ids: face value, sale price, discount
            face_div = item.find("div", class_=lambda x: x and "eu6gvn920" in x)
            sale_div = item.find("div", class_=lambda x: x and "eu6gvn919" in x)
            disc_span = item.find("span", class_=lambda x: x and "eu6gvn914" in x)
            
            if face_div and sale_div and disc_span:
                face_text = face_div.get_text()
                disc_text = disc_span.get_text()
                
                # Read the inner span only, so the price isn't read twice
                sale_text = sale_div.find("span").get_text() if sale_div.find("span") else sale_div.get_text()
                
                face = float(face_text.replace("$", "").replace(",", "").strip())
                sale = float(sale_text.replace("$", "").replace(",", "").strip())
                pct  = float(disc_text.replace("%", "").strip())
                
                cards.append({
                    "site":         "cardcash",
                    "face_value":   face,
                    "discount_pct": pct,
                    "sale_price":   sale,
                    "savings":      round(face - sale, 2),
                })
        except (AttributeError, ValueError, IndexError):
            # Skip a row whose layout doesn't match
            continue
 
    return sorted(cards, key=lambda c: c["face_value"], reverse=True)
