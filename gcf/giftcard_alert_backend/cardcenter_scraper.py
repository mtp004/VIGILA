import re

from bs4 import BeautifulSoup


def is_out_of_stock(html: str) -> bool:
    """
    Check whether a CardCenter page says the brand is sold out.

    CardCenter replaces the listings with an "out of stock" heading.

    Args:
        html: The page's HTML.

    Returns:
        True if the brand is sold out.
    """
    soup = BeautifulSoup(html, "html.parser")
    return any("out of stock" in h2.get_text().lower() for h2 in soup.find_all("h2"))


# Each card: {face_value, discount_pct, sale_price, savings}
def parse_html_discounts(html: str) -> list[dict]:
    """
    Read every listed card from a CardCenter page.

    Args:
        html: The page's HTML.

    Returns:
        One dict per card {site, face_value, discount_pct, sale_price, savings},
        highest face value first.
    """
    soup = BeautifulSoup(html, "html.parser")
    cards = []

    def money(text):
        return float(text.replace("$", "").replace(",", "").strip())

    # One <li> per listing: a card value <p>, a "Save 10%" <span> and a price <p>.
    # Matched by the "Save" text because the class names are only styling.
    for item in soup.find_all("li"):
        try:
            save = item.find("span", string=re.compile(r"^\s*Save [\d.]+%\s*$"))
            if save is None:
                continue
            prices = item.find_all("p")
            face = money(prices[0].get_text())
            sale = money(prices[-1].get_text())
            pct = float(re.search(r"[\d.]+", save.get_text()).group())

            cards.append({
                "site":         "cardcenter",
                "face_value":   face,
                "discount_pct": pct,
                "sale_price":   sale,
                "savings":      round(face - sale, 2),
            })
        except (AttributeError, ValueError, IndexError):
            # Skip a row whose layout doesn't match
            continue

    return sorted(cards, key=lambda c: c["face_value"], reverse=True)
