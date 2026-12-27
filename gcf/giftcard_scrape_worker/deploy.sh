#!/usr/bin/env bash
# Deploys the us-east1 scrape worker, lets only the scraper call it, and points the
# scraper at it. Run from anywhere: bash gcf/giftcard_scrape_worker/deploy.sh
# With --code-only (used by GitHub Actions) it only uploads new code and leaves
# who may call the worker, and the scraper's link to it, unchanged.
set -euo pipefail

CODE_ONLY=false
case "${1:-}" in
  "") ;;
  --code-only) CODE_ONLY=true ;;
  *) echo "Usage: bash gcf/giftcard_scrape_worker/deploy.sh [--code-only]" >&2; exit 1 ;;
esac

PROJECT=vigila-d6c82
WORKER_REGION=us-east1
SCRAPER_SERVICE=giftcard-scraper
SCRAPER_REGION=us-central1
FUNCTION=giftcard-scrape-worker

HERE="$(cd "$(dirname "$0")" && pwd)"
SHARED="$HERE/../giftcard_alert_backend"

# Copy the gcf/shared files in first, so the scraper folder has firebase_db.py's latest version
bash "$HERE/../sync_shared.sh"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT

# Assemble the source: this function's files + the shared scraper modules
cp "$HERE/main.py" "$HERE/requirements.txt" "$BUILD/"
cp "$SHARED"/scraper_orchestrator.py "$SHARED"/cardcash_scraper.py \
   "$SHARED"/carddepot_scraper.py "$SHARED"/gcx_scraper.py "$SHARED"/cardcenter_scraper.py \
   "$SHARED"/firebase_db.py "$BUILD/"

# --no-allow-unauthenticated changes access, so code-only leaves it out and the
# worker keeps its current access
ACCESS=--no-allow-unauthenticated
if $CODE_ONLY; then ACCESS=; fi

gcloud functions deploy "$FUNCTION" \
  --project="$PROJECT" --region="$WORKER_REGION" --gen2 \
  --runtime=python312 --source="$BUILD" --entry-point=scrape \
  --trigger-http ${ACCESS:+"$ACCESS"} \
  --memory=4Gi --cpu=2 --timeout=540s --max-instances=1 --quiet

if $CODE_ONLY; then
  echo "Deployed new code to $FUNCTION (access unchanged)"
  exit 0
fi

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
