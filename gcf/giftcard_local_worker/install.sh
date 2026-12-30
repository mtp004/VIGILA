#!/usr/bin/env bash
# Installs the daily local run (11am). Run again after changing the scraper:
#   bash gcf/giftcard_local_worker/install.sh
# Copied out of the repo because background jobs can't read the Desktop.
# Turn off: launchctl bootout gui/$(id -u)/com.vigila.giftcard-local-worker
set -euo pipefail
cd "$(dirname "$0")"

APP="$HOME/.vigila-giftcard"
LABEL=com.vigila.giftcard-local-worker
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

mkdir -p "$APP"
cp ../giftcard_alert_backend/*.py run.py "$APP/"
[ -d "$APP/venv" ] || python3.12 -m venv "$APP/venv"
"$APP/venv/bin/pip" install -q -r ../giftcard_alert_backend/requirements.txt
"$APP/venv/bin/playwright" install chromium

# Stays awake until the run ends. The cloud runs on even hours, so 11 avoids overlap.
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/caffeinate</string><string>-i</string>
    <string>$APP/venv/bin/python</string><string>-u</string><string>$APP/run.py</string>
  </array>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin</string>
  </dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>11</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/vigila-giftcard.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/vigila-giftcard.log</string>
</dict></plist>
XML
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed. Runs daily at 11am; logs: giftcard-local-worker in Cloud Logging, or ~/Library/Logs/vigila-giftcard.log if that fails"
