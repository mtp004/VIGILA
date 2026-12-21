from bs4 import BeautifulSoup
        
def is_out_of_stock(html: str) -> bool:
    """
    Check whether a CardDepot page says the brand is sold out.

    CardDepot greys out the brand's own card in its header (.brand-meta) and labels it
    "Out of Stock". Greyed cards elsewhere on the page are other brands, so they don't count.

    Args:
        html: The page's HTML.

    Returns:
        True if the brand is sold out.
    """
    soup = BeautifulSoup(html, "html.parser")
    return soup.select_one(".brand-meta figure.card--disabled") is not None

# Each card: {face_value, discount_pct, sale_price, savings}
def parse_html_discounts(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    cards = []
    for item in soup.find_all("label", class_="brand-item"):
        try:
            face_text = item.find("div", class_="brand-item-value").get_text()
            disc_text = item.find("div", class_="brand-item-discount").get_text()
            sale_text = item.find("div", class_="brand-item-price").get_text()
            
            face = float(face_text.replace("$", "").replace(",", "").strip())
            pct  = float(disc_text.replace("% off", "").strip())
            sale = float(sale_text.replace("$", "").replace(",", "").strip())
            
            cards.append({
                "face_value":   face,
                "discount_pct": pct,
                "sale_price":   sale,
                "savings":      round(face - sale, 2),
            })
        except (AttributeError, ValueError):
            continue
    return sorted(cards, key=lambda c: c["face_value"], reverse=True)