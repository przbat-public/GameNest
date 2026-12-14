#!/bin/bash
# Stops the GameNest LaunchAgent (the macOS service that starts GameNest after login)
# and removes its plist. Logs are kept.
#
#   scripts/macos/uninstall-launchd.sh [--dry-run]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=common.sh
. "$SCRIPT_DIR/common.sh"

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) echo 'Usage: uninstall-launchd.sh [--dry-run]'; exit 0 ;;
    *) die "unknown option: $arg (usage: uninstall-launchd.sh [--dry-run])" ;;
  esac
done

require_macos
refuse_root

if [ "$DRY_RUN" = 1 ]; then
  echo 'Dry run: nothing is changed.'
  if job_loaded; then
    echo "Would stop the job: launchctl bootout $LAUNCHD_TARGET"
  else
    echo "The $GAMENEST_LABEL job is not loaded."
  fi
  if [ -f "$PLIST_PATH" ]; then
    echo "Would remove $PLIST_PATH"
  else
    echo "No plist at $PLIST_PATH"
  fi
  echo "Logs would stay in $LOG_DIR"
  exit 0
fi

if job_loaded; then
  echo "Stopping $GAMENEST_LABEL..."
  launchctl bootout "$LAUNCHD_TARGET" 2>/dev/null || true
  wait_until_unloaded
else
  echo "The $GAMENEST_LABEL job is not loaded."
fi
if [ -f "$PLIST_PATH" ]; then
  rm -f "$PLIST_PATH"
  echo "Removed $PLIST_PATH"
fi
echo "GameNest no longer starts at login. Logs are kept in $LOG_DIR"
