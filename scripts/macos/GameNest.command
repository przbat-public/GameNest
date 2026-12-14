#!/bin/bash
# Double-click in Finder to run GameNest in a Terminal window. The Mac stays awake
# while it runs (caffeinate -is). Press Ctrl+C or close the window to stop.
# To start GameNest automatically at login instead, use install-launchd.sh.
set -euo pipefail

# Finder may open this through a symlink (for example one on the Desktop): find the real file.
here="${BASH_SOURCE[0]}"
while [ -L "$here" ]; do
  link="$(readlink "$here")"
  case "$link" in
    /*) here="$link" ;;
    *) here="$(dirname "$here")/$link" ;;
  esac
done
SCRIPT_DIR="$(cd "$(dirname "$here")" && pwd -P)"
# shellcheck source=common.sh
. "$SCRIPT_DIR/common.sh"

require_macos
cd "$REPO_ROOT"
NODE_BIN="$(resolve_node)"

if job_loaded; then
  echo "GameNest is installed as a background service ($GAMENEST_LABEL) and starts by itself."
  echo "See its status and addresses with: $SCRIPT_DIR/status.sh"
  exit 0
fi

port="${PORT:-$DEFAULT_PORT}"
echo "Starting GameNest from $REPO_ROOT"
if [ -n "${PORT+set}" ]; then
  # server.js treats any PORT in the environment as fixed and exits if it is taken.
  echo "Players open (GameNest stops if port $port is taken):"
else
  echo "Players open (if port $port is taken, the server picks the next one and prints it below):"
fi
print_urls "$port"
echo 'Keep this window open. Press Ctrl+C or close the window to stop GameNest.'
echo
exec /usr/bin/caffeinate -is "$NODE_BIN" server.js
