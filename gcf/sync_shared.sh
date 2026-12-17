#!/usr/bin/env bash
# Copies gcf/shared/gmail.py into every backend that sends email. Run after editing it.
set -euo pipefail
cd "$(dirname "$0")"
for d in giftcard_alert_backend volume_alert_backend volume_profile_backend; do
  cp shared/gmail.py "$d/gmail.py"
done
echo "Copied shared/gmail.py into 3 backends"
