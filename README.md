# VIGILA

VIGILA is a full-stack alerting platform that watches the markets and the gift card resale sites so you don't have to. It combines a stock volume/price alert system with a gift card discount scraper, and notifies you by email the moment something crosses your threshold.

**Live app:** [vigilasolutions.web.app](https://vigilasolutions.web.app)

## What it does

- **Stock volume alerts** — Track tickers and get notified when trading volume spikes relative to a 5-day rolling average (outlier-resistant, wider lookback window), paired with same-day price change.
- **Gift card discount alerts** — Scrapes CardCash, CardDepot, CardCenter, and GCX for discounted gift cards matching a brand, discount %, and value range you set, and emails you when a new platform crosses your threshold.
- **Position sizing tool** — A quantitative leverage calculator built on geometric Brownian motion (GBM) barrier-breach probability. Given a cash amount, a drawdown tolerance, and a confidence level, it solves for the maximum safe leverage on an index (e.g. SPY) using `scipy.optimize.brentq`, plus a secondary risk-reward-optimal leverage recommendation.
- **Allowlisted signup** — New account creation is gated through a Firebase blocking function against a configurable allowlist.

## Tech stack

**Frontend**

- React 19 + TypeScript, built with Vite
- React Router for client-side routing
- Firebase Auth + Firestore (client SDK)
- Bootstrap for styling

**Backend**

- Python Cloud Functions / Cloud Run services:
  - `gcf/position_analysis_backend` — GBM-based position sizing endpoint (`scipy`, `numpy`, `yfinance`)
  - `gcf/giftcard_alert_backend` — FastAPI + Playwright scraper orchestrator, containerized and deployed to Cloud Run
  - `gcf/giftcard_scrape_worker` — second scraper that takes half the brands
  - `gcf/giftcard_local_worker` — daily local run for the sites the cloud scraper skips
  - `gcf/volume_alert_backend` and `gcf/volume_profile_backend` — scheduled volume and volume profile alert checkers
- Firebase Cloud Functions (TypeScript) — `functions/` handles the pre-signup allowlist check, order emails, and syncing the gift card schedule
- Firestore as the primary datastore, with per-user subcollections for `volume_alerts` and `giftcard_alerts`
- Cloud Scheduler (OIDC-authenticated) triggers the periodic alert checks
- Gmail SMTP for email delivery

## Project structure

```
VIGILA/
├── src/                          # React frontend
│   ├── assets/components/        # Pages & UI (Dashboard, StockAlertPage, GiftcardAlertPage, modals, etc.)
│   ├── assets/APIs/               # Firestore/ticker-search client wrappers
│   └── hooks/                     # Custom React hooks
├── functions/                    # Firebase Cloud Functions (TS) — signup allowlist, order emails, schedule sync
├── gcf/
│   ├── giftcard_alert_backend/    # Gift card scraper (FastAPI + Playwright, Cloud Run)
│   ├── giftcard_scrape_worker/    # Second scraper, takes half the brands
│   ├── giftcard_local_worker/     # Daily local run for some gift card sites
│   ├── volume_alert_backend/      # Scheduled volume alert checker
│   ├── volume_profile_backend/    # Scheduled volume profile alert checker
│   ├── position_analysis_backend/ # GBM position sizing HTTP function
│   ├── shared/                    # Files copied into the backends by sync_shared.sh
│   └── deploy.sh                  # Deploys the Python backends
└── firebase.json                 # Hosting & functions config
```

## Getting started

### Frontend

```bash
npm install
npm run dev
```

### Firebase Functions (signup allowlist)

```bash
cd functions
npm install
npm run build
```

### Python backends

Each backend under `gcf/` has its own `requirements.txt`:

```bash
cd gcf/position_analysis_backend   # or giftcard_alert_backend
pip install -r requirements.txt
```

The gift card backend runs in a Docker container (Playwright + Uvicorn) intended for Cloud Run:

```bash
cd gcf/giftcard_alert_backend
docker build -t giftcard-alert-backend .
```

### Daily local run

Sites in the cloud scraper's `PAUSED_SITES` are checked once a day from a local machine instead. It runs
the same scraper code and saves to the same database. To install it, or to update it after changing the
scraper code:

```bash
gcloud auth application-default login   # first time only
bash gcf/giftcard_local_worker/install.sh
```

Logs go to Cloud Logging as `giftcard-local-worker`, or to a local file if that fails. The schedule and
that file's location are set in `install.sh`.

### Environment variables

- **`SENDER_EMAIL`**: the Gmail address that sends the emails. Set it in `functions/.env` and `gcf/.env.yaml`.
- **`SCRAPE_WORKER_URL`**: the scrape worker's address. Set it in `gcf/.env.yaml`.
- **`GMAIL_APP_PASSWORD`**: the Gmail app password. Keep it in Secret Manager, never in a file.

## Deployment

- **Frontend:** `firebase deploy --only hosting`
- **Firebase Functions:** `firebase deploy --only functions`
- **Python backends:** `bash gcf/deploy.sh scraper|worker|volume|volume-profile|all`. It copies
  `gcf/shared/gmail.py` into each backend, and passes the Gmail secret and every variable in
  `gcf/.env.yaml` (`SENDER_EMAIL` and `SCRAPE_WORKER_URL`). Variables not in that file are removed.
  GitHub's scraper deploys don't have the file, so they keep the current ones.
- **Automatic:** pushing changes in `gcf/giftcard_alert_backend` or `gcf/giftcard_scrape_worker` to `main`
  runs the gift card tests on GitHub, then deploys both if they pass.
- **Position sizing:** deploy via `gcloud functions deploy`
