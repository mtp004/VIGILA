#!/usr/bin/env bash
# Deploys the Python backends with the right flags and secrets.
#   bash gcf/deploy.sh scraper|worker|volume|volume-profile|all
# Copies shared/gmail.py into each backend first. Settings not passed here
# (memory, SENDER_EMAIL, service account) keep their current values.
set -euo pipefail
cd "$(dirname "$0")"

PROJECT=vigila-d6c82
REGION=us-central1
SECRET="GMAIL_APP_PASSWORD=GMAIL_APP_PASSWORD:latest"

deploy_scraper() {
  gcloud run deploy giftcard-scraper --project="$PROJECT" --region="$REGION" \
    --source=giftcard_alert_backend --no-allow-unauthenticated \
    --update-secrets="$SECRET" --quiet
}

deploy_worker() {
  bash giftcard_scrape_worker/deploy.sh
}

# Stock alert functions, called by Cloud Scheduler
deploy_function() {
  local name=$1 dir=$2
  gcloud functions deploy "$name" --project="$PROJECT" --region="$REGION" --gen2 \
    --runtime=python312 --source="$dir" --entry-point="$name" \
    --trigger-http --no-allow-unauthenticated \
    --set-secrets="$SECRET" --quiet
}

target=${1:-}
case "$target" in
  scraper|worker|volume|volume-profile|all) ;;
  *) echo "Usage: bash gcf/deploy.sh scraper|worker|volume|volume-profile|all" >&2; exit 1 ;;
esac

bash sync_shared.sh
find . -name __pycache__ -type d -prune -exec rm -rf {} +

case "$target" in
  scraper)        deploy_scraper ;;
  worker)         deploy_worker ;;
  volume)         deploy_function check_volume_alerts volume_alert_backend ;;
  volume-profile) deploy_function check_volume_profile_alerts volume_profile_backend ;;
  all)
    deploy_scraper
    deploy_worker
    deploy_function check_volume_alerts volume_alert_backend
    deploy_function check_volume_profile_alerts volume_profile_backend
    ;;
esac
echo "Deployed: $target"
