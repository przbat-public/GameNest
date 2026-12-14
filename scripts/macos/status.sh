#!/bin/bash
# Shows whether the GameNest LaunchAgent (the macOS service that starts GameNest after
# login) is running, the addresses players open and the last lines of its logs.
#
#   scripts/macos/status.sh [LINES]   (log lines to show, default 20)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=common.sh
. "$SCRIPT_DIR/common.sh"

LINES_ARG="${1:-20}"
case "$LINES_ARG" in
  ''|*[!0-9]*) die 'usage: status.sh [LINES]' ;;
esac

require_macos

echo "GameNest LaunchAgent ($GAMENEST_LABEL)"
if [ -f "$PLIST_PATH" ]; then
  echo "  plist:   $PLIST_PATH"
else
  echo "  plist:   not installed (run $SCRIPT_DIR/install-launchd.sh)"
fi

pid=''
if job_loaded; then
  # Top-level fields of `launchctl print` (one tab deep): state, pid, runs, last exit.
  launchctl print "$LAUNCHD_TARGET" 2>/dev/null \
    | awk '/^\t(state|pid|runs|last exit code|last terminating signal) = / { sub(/^\t/, "  "); print }' || true
  pid="$(job_pid)"
else
  echo '  launchd: not loaded'
fi

if [ -n "$pid" ]; then
  port="$(listening_port "$pid")"
  if [ -n "$port" ]; then
    echo "Players open:"
    print_urls "$port"
  else
    echo "The server process runs but is not listening yet (or failed to bind); see the logs."
  fi
fi

awake="$(pmset -g assertions 2>/dev/null | grep -i 'caffeinate' || true)"
if [ -n "$awake" ]; then
  echo 'Keep-awake assertions (caffeinate):'
  printf '%s\n' "$awake"
fi

for log in "$OUT_LOG" "$ERR_LOG"; do
  echo
  if [ -f "$log" ]; then
    echo "== last $LINES_ARG lines of $log =="
    tail -n "$LINES_ARG" "$log"
  else
    echo "(no log yet at $log)"
  fi
done
