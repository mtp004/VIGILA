"""giftcard-scrape-worker: scrapes a list of gift card URLs and returns the results.

Called by the giftcard-scraper Cloud Run service (scraper_orchestrator.run_orchestrator)
with half the brands. Deployed with --no-allow-unauthenticated, so only service
accounts granted roles/run.invoker can call it.

The scraper modules (scraper_orchestrator.py and the three *_scraper.py files) are
copied in from ../giftcard_alert_backend at deploy time by deploy.sh.
"""
import os
import sys
import asyncio
import subprocess

# Cloud Functions has no build step to install Chromium, so download it into /tmp
# on cold start (once per instance).
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/tmp/ms-playwright")

import firebase_admin
import functions_framework
from firebase_admin import firestore
from scraper_orchestrator import scrape_locally

if not firebase_admin._apps:
    firebase_admin.initialize_app()
db = firestore.client()

MAX_URLS = 100
_browser_installed = False


def ensure_browser():
    global _browser_installed
    if not _browser_installed:
        print("[*] Installing Chromium headless shell (cold start)...")
        subprocess.run([sys.executable, "-m", "playwright", "install", "--only-shell", "chromium"], check=True)
        _browser_installed = True


@functions_framework.http
def scrape(request):
    body = request.get_json(silent=True) or {}
    urls = body.get("urls")
    if not isinstance(urls, list) or not all(isinstance(u, str) for u in urls) or len(urls) > MAX_URLS:
        return {"error": f"Body must be {{\"urls\": [<up to {MAX_URLS} strings>]}}"}, 400

    ensure_browser()
    print(f"[*] Worker scraping {len(urls)} URLs")
    # Uses the saved GCX session but never writes it back; only Cloud Run does that.
    results = asyncio.run(scrape_locally(urls, db, save_session=False))
    return {"results": results}
