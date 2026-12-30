import os
import base64
import asyncio
import subprocess
from functools import partial

import google.auth
from google.auth.transport.requests import AuthorizedSession


def notify(text: str) -> None:
    subprocess.run(["osascript", "-e", f'display notification "{text}" with title "Vigila gift card check"'])


def google_get(url: str) -> dict:
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    response = AuthorizedSession(credentials).get(url)
    response.raise_for_status()
    return response.json()


notify("Running for about 7 minutes. Keep the lid open.")
try:
    # Same settings Cloud Run has. The email login is fetched each run, never saved here.
    os.environ["GOOGLE_CLOUD_PROJECT"] = "vigila-d6c82"
    service = google_get("https://run.googleapis.com/v2/projects/vigila-d6c82/locations/us-central1/services/giftcard-scraper")
    cloud_env = {e["name"]: e.get("value") for e in service["template"]["containers"][0]["env"]}
    os.environ["SENDER_EMAIL"] = cloud_env["SENDER_EMAIL"]
    secret = google_get("https://secretmanager.googleapis.com/v1/projects/vigila-d6c82/secrets/GMAIL_APP_PASSWORD/versions/latest:access")
    os.environ["GMAIL_APP_PASSWORD"] = base64.b64decode(secret["payload"]["data"]).decode()

    import main
    import scraper_orchestrator

    main.PAUSED_SITES = {"gcx", "cardcenter"}  # the cloud run checks these
    scraper_orchestrator.load_gcx_session = lambda db: None  # only the cloud run may refresh the GCX login
    # One more try than the cloud's 3, since a failed page isn't checked again until tomorrow
    scraper_orchestrator.scrape_worker = partial(scraper_orchestrator.scrape_worker, max_attempts=4)

    result = asyncio.run(main.trigger_giftcard_alerts())
    print(result)
    notify(f"Done. Users emailed: {result.get('users_emailed', 0)}. You can close the lid.")
except Exception:
    notify("Failed. See ~/Library/Logs/vigila-giftcard.log")
    raise
