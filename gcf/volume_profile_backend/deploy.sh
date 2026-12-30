#!/usr/bin/env bash
# Deploys the volume profile alert function, called by Cloud Scheduler. Run from anywhere:
#   bash gcf/volume_profile_backend/deploy.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"

# Copy the gcf/shared files in first, so this folder has their latest version
bash "$HERE/../sync_shared.sh"
find "$HERE" -name __pycache__ -type d -prune -exec rm -rf {} +

gcloud functions deploy check_volume_profile_alerts --project=vigila-d6c82 --region=us-central1 --gen2 \
  --runtime=python312 --source="$HERE" --entry-point=check_volume_profile_alerts \
  --trigger-http --no-allow-unauthenticated \
  --set-secrets="GMAIL_APP_PASSWORD=GMAIL_APP_PASSWORD:latest" --env-vars-file="$HERE/../.env.yaml" --quiet
