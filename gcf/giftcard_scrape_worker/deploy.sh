#!/usr/bin/env bash
# Deploys giftcard-scrape-worker to us-east1 (different outbound IPs from the
# us-central1 Cloud Run scraper), lets only the scraper's service account call it,
# and points the scraper at it.
#
# Run from anywhere:  bash gcf/giftcard_scrape_worker/deploy.sh
# Deploy the updated giftcard-scraper Cloud Run image (new scraper_orchestrator.py)
# before or after this. Until SCRAPE_WORKER_URL is set, the scraper runs everything locally.
set -euo pipefail

PROJECT=vigila-d6c82
WORKER_REGION=us-east1
SCRAPER_SERVICE=giftcard-scraper
SCRAPER_REGION=us-central1
FUNCTION=giftcard-scrape-worker

HERE="$(cd "$(dirname "$0")" && pwd)"
SHARED="$HERE/../giftcard_alert_backend"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT

# Assemble the source: this function's files + the shared scraper modules
cp "$HERE/main.py" "$HERE/requirements.txt" "$BUILD/"
cp "$SHARED"/scraper_orchestrator.py "$SHARED"/cardcash_scraper.py \
   "$SHARED"/carddepot_scraper.py "$SHARED"/gcx_scraper.py "$BUILD/"

gcloud functions deploy "$FUNCTION" \
  --project="$PROJECT" --region="$WORKER_REGION" --gen2 \
  --runtime=python312 --source="$BUILD" --entry-point=scrape \
  --trigger-http --no-allow-unauthenticated \
  --memory=4Gi --cpu=2 --timeout=540s --max-instances=1

# Only the Cloud Run scraper's service account may invoke the function
SA="$(gcloud run services describe "$SCRAPER_SERVICE" --project="$PROJECT" --region="$SCRAPER_REGION" \
      --format='value(spec.template.spec.serviceAccountName)')"
if [ -z "$SA" ]; then
  NUM="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
  SA="${NUM}-compute@developer.gserviceaccount.com"
fi
gcloud functions add-invoker-policy-binding "$FUNCTION" \
  --project="$PROJECT" --region="$WORKER_REGION" --member="serviceAccount:$SA"

URL="$(gcloud functions describe "$FUNCTION" --project="$PROJECT" --region="$WORKER_REGION" \
       --format='value(serviceConfig.uri)')"
gcloud run services update "$SCRAPER_SERVICE" --project="$PROJECT" --region="$SCRAPER_REGION" \
  --update-env-vars="SCRAPE_WORKER_URL=$URL"

echo "Deployed $FUNCTION at $URL (invoker: $SA)"
