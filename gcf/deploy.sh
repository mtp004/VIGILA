#!/usr/bin/env bash
# Deploys the Python backends by running each one's own deploy.sh.
#   bash gcf/deploy.sh scraper|worker|worker-code|volume|volume-profile|all
# worker-code only uploads the worker's code (used by GitHub Actions); worker
# also sets who may call it.
set -euo pipefail
cd "$(dirname "$0")"

target=${1:-}
case "$target" in
  scraper)        bash giftcard_alert_backend/deploy.sh ;;
  worker)         bash giftcard_scrape_worker/deploy.sh ;;
  worker-code)    bash giftcard_scrape_worker/deploy.sh --code-only ;;
  volume)         bash volume_alert_backend/deploy.sh ;;
  volume-profile) bash volume_profile_backend/deploy.sh ;;
  all)
    bash giftcard_alert_backend/deploy.sh
    bash giftcard_scrape_worker/deploy.sh
    bash volume_alert_backend/deploy.sh
    bash volume_profile_backend/deploy.sh
    ;;
  *) echo "Usage: bash gcf/deploy.sh scraper|worker|worker-code|volume|volume-profile|all" >&2; exit 1 ;;
esac
echo "Deployed: $target"
