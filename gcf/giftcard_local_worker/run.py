"""Runs the giftcard-scraper from this Mac for the sites that block the cloud one.
install.sh copies this next to the giftcard_alert_backend code and schedules it daily."""
import os
import json
import asyncio
import subprocess
from functools import partial


def notify(text: str) -> None:
    subprocess.run(["osascript", "-e", f'display notification "{text}" with title "Vigila gift card check"'])


def gcloud(*args: str) -> str:
    return subprocess.run(["gcloud", *args, "--project=vigila-d6c82"],
                          check=True, capture_output=True, text=True).stdout.strip()


notify("Running for about 7 minutes. Keep the lid open.")
try:
    # Same settings Cloud Run has. The email login is fetched each run, never saved here.
    os.environ["GOOGLE_CLOUD_PROJECT"] = "vigila-d6c82"
    service = json.loads(gcloud("run", "services", "describe", "giftcard-scraper", "--region=us-central1", "--format=json"))
    cloud_env = {e["name"]: e.get("value") for e in service["spec"]["template"]["spec"]["containers"][0]["env"]}
    os.environ["SENDER_EMAIL"] = cloud_env["SENDER_EMAIL"]
    os.environ["GMAIL_APP_PASSWORD"] = gcloud("secrets", "versions", "access", "latest", "--secret=GMAIL_APP_PASSWORD")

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
