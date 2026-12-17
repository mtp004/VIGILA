#!/usr/bin/env bash
# Copies the gcf/shared files into every backend. Run after editing them.
set -euo pipefail
cd "$(dirname "$0")"
for d in giftcard_alert_backend volume_alert_backend volume_profile_backend; do
  cp shared/gmail.py shared/firebase_db.py "$d/"
done
echo "Copied shared files into 3 backends"
