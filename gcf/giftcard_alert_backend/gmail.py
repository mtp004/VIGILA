"""Sends HTML email from the Vigila Gmail account (GMAIL_APP_PASSWORD secret, SENDER_EMAIL env).
Edit gcf/shared/gmail.py, then run gcf/sync_shared.sh to copy it into each backend."""
import os
import smtplib
from email.mime.text import MIMEText

SENDER_EMAIL = os.environ.get("SENDER_EMAIL")
GMAIL_APP_PASSWORD = os.environ.get("GMAIL_APP_PASSWORD")


def email_configured() -> bool:
    return bool(SENDER_EMAIL and GMAIL_APP_PASSWORD)


def send_html_email(to: str, subject: str, html: str) -> None:
    """
    Send an HTML email from the Vigila Gmail account.

    Args:
        to: Recipient address.
        subject: Subject line.
        html: HTML body.

    Raises:
        smtplib.SMTPException: If Gmail rejects the login or the message.
    """
    msg = MIMEText(html, "html")
    msg["Subject"] = subject
    msg["From"] = SENDER_EMAIL
    msg["To"] = to
    with smtplib.SMTP_SSL("smtp.gmail.com", 465) as smtp:
        smtp.login(SENDER_EMAIL, GMAIL_APP_PASSWORD)
        smtp.send_message(msg)
