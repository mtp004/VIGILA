#!/usr/bin/env bash
# Deploys the gift card scraper to Cloud Run. Run from anywhere:
#   bash gcf/giftcard_alert_backend/deploy.sh
# Settings not passed here (CPU, memory, env vars, service account) keep their
# current values.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"

# Copy the gcf/shared files in first, so this folder has their latest version
bash "$HERE/../sync_shared.sh"
find "$HERE" -name __pycache__ -type d -prune -exec rm -rf {} +

# GitHub doesn't have this file, so its deploys skip it and keep the current env vars
ENV_FILE="$HERE/../.env.yaml"
[ -f "$ENV_FILE" ] || ENV_FILE=

gcloud run deploy giftcard-scraper --project=vigila-d6c82 --region=us-central1 \
  --source="$HERE" --no-allow-unauthenticated \
  --update-secrets="GMAIL_APP_PASSWORD=GMAIL_APP_PASSWORD:latest" ${ENV_FILE:+"--env-vars-file=$ENV_FILE"} --quiet
