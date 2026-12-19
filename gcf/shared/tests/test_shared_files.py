"""Each backend deploys its own copy of the gcf/shared files; fail if one drifted."""
from pathlib import Path

GCF = Path(__file__).resolve().parent.parent.parent

def test_copies_match_shared():
    for name in ("gmail.py", "firebase_db.py"):
        shared = (GCF / "shared" / name).read_text()
        for backend in ("giftcard_alert_backend", "volume_alert_backend", "volume_profile_backend"):
            assert (GCF / backend / name).read_text() == shared, \
                f"{backend}/{name} differs from shared/{name}; run gcf/sync_shared.sh"


def test_send_html_email_builds_message(monkeypatch):
    import gmail
    sent = {}

    class FakeSMTP:
        def __init__(self, host, port): sent["server"] = (host, port)
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def login(self, user, password): sent["login"] = (user, password)
        def send_message(self, msg): sent["msg"] = msg

    monkeypatch.setattr(gmail, "SENDER_EMAIL", "sender@example.com")
    monkeypatch.setattr(gmail, "GMAIL_APP_PASSWORD", "app-pass")
    monkeypatch.setattr(gmail.smtplib, "SMTP_SSL", FakeSMTP)
    gmail.send_html_email("to@example.com", "Subject", "<p>Hi</p>")

    assert sent["server"] == ("smtp.gmail.com", 465)
    assert sent["login"] == ("sender@example.com", "app-pass")
    msg = sent["msg"]
    assert (msg["To"], msg["From"], msg["Subject"]) == ("to@example.com", "sender@example.com", "Subject")
    assert msg.get_content_type() == "text/html" and "<p>Hi</p>" in msg.get_payload()
