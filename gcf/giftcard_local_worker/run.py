import io
import os
import sys
import base64
import asyncio
import traceback
import subprocess
from functools import partial

import google.auth
from google.auth.transport.requests import AuthorizedSession


def notify(text: str) -> None:
    subprocess.run(["osascript", "-e", f'display notification "{text}" with title "Vigila gift card check"'])


def google_request(method: str, url: str, **kwargs) -> dict:
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    response = AuthorizedSession(credentials).request(method, url, **kwargs)
    response.raise_for_status()
    return response.json()


def send_log(text: str) -> None:
    """Sends the run's output to Cloud Logging, or to the local log file if that fails."""
    try:
        google_request("POST", "https://logging.googleapis.com/v2/entries:write", json={
            "logName": "projects/vigila-d6c82/logs/giftcard-local-worker",
            "resource": {"type": "global"},
            "entries": [{"textPayload": line} for line in text.splitlines() if line],
        })
    except Exception as e:
        print(f"Couldn't log to the cloud: {e}\n{text}")


notify("Running for about 7 minutes. Keep the lid open.")
message = "Failed. Check Google Cloud logs, or ~/Library/Logs/vigila-giftcard.log"
sys.stdout = io.StringIO()  # keeps what's printed until the end
try:
    # Same settings Cloud Run has. The email login is fetched each run, never saved here.
    os.environ["GOOGLE_CLOUD_PROJECT"] = "vigila-d6c82"
    service = google_request("GET", "https://run.googleapis.com/v2/projects/vigila-d6c82/locations/us-central1/services/giftcard-scraper")
    cloud_env = {e["name"]: e.get("value") for e in service["template"]["containers"][0]["env"]}
    os.environ["SENDER_EMAIL"] = cloud_env["SENDER_EMAIL"]
    secret = google_request("GET", "https://secretmanager.googleapis.com/v1/projects/vigila-d6c82/secrets/GMAIL_APP_PASSWORD/versions/latest:access")
    os.environ["GMAIL_APP_PASSWORD"] = base64.b64decode(secret["payload"]["data"]).decode()

    import main
    import scraper_orchestrator

    main.PAUSED_SITES = {"gcx", "cardcenter"}  # the cloud run checks these
    scraper_orchestrator.load_gcx_session = lambda db: None  # only the cloud run may refresh the GCX login
    # One more try than the cloud's 3, since a failed page isn't checked again until tomorrow
    scraper_orchestrator.scrape_worker = partial(scraper_orchestrator.scrape_worker, max_attempts=4)

    result = asyncio.run(main.trigger_giftcard_alerts())
    print(result)
    message = f"Done. Users emailed: {result.get('users_emailed', 0)}. You can close the lid."
except Exception:
    print(traceback.format_exc())
    raise
finally:
    output, sys.stdout = sys.stdout.getvalue(), sys.__stdout__
    send_log(output)
    notify(message)
