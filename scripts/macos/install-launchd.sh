#!/bin/bash
# Installs GameNest as a per-user LaunchAgent (a macOS background service): it starts
# at login, launchd restarts it when it exits (crash, kill), and caffeinate -is keeps
# the Mac from sleeping while it runs. Running the script again replaces the job (for
# example after upgrading Node.js).
#
#   scripts/macos/install-launchd.sh [--port N] [--node /path/to/node] [--dry-run]
#
# --dry-run prints the plist on stdout and the planned steps on stderr; nothing changes.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=common.sh
. "$SCRIPT_DIR/common.sh"

usage() {
  cat >&2 <<'EOF'
Usage: install-launchd.sh [--port N] [--node /path/to/node] [--dry-run]
  --port N     always listen on port N (1-65535). Without it the server uses 3000,
               or the next free port up to 3005 if 3000 is taken.
  --node PATH  node to run (default: node on PATH, resolved to the real binary)
  --dry-run    print the plist and what would be done, change nothing
EOF
}

bad_port() {
  usage
  die "--port needs a number from 1 to 65535"
}

DRY_RUN=0
PORT_ARG=''
NODE_ARG=''
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --port)
      if [ $# -lt 2 ]; then bad_port; fi
      PORT_ARG="$2"
      shift
      if [ -z "$PORT_ARG" ]; then bad_port; fi
      ;;
    --port=*)
      PORT_ARG="${1#--port=}"
      if [ -z "$PORT_ARG" ]; then bad_port; fi
      ;;
    --node)
      if [ $# -lt 2 ]; then usage; die '--node needs a path'; fi
      NODE_ARG="$2"
      shift
      ;;
    --node=*) NODE_ARG="${1#--node=}" ;;
    -h|--help) usage; exit 0 ;;
    *) usage; die "unknown option: $1" ;;
  esac
  shift
done

if [ -n "$PORT_ARG" ]; then
  case "$PORT_ARG" in
    *[!0-9]*) bad_port ;;
  esac
  if [ "${#PORT_ARG}" -gt 5 ]; then bad_port; fi
  PORT_ARG=$((10#$PORT_ARG))
  if [ "$PORT_ARG" -lt 1 ] || [ "$PORT_ARG" -gt 65535 ]; then bad_port; fi
fi

require_macos
refuse_root
if [ ! -f "$REPO_ROOT/server.js" ]; then
  die "server.js not found in $REPO_ROOT"
fi
NODE_BIN="$(resolve_node "$NODE_ARG")"

xml_escape() {
  printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'
}

# ProcessType Interactive: without it launchd limits the processor and input/output use
# of a background job (CPU/IO throttling), which would slow bots and broadcasts.
# launchd's default open-file soft limit is 256 (hard: unlimited), too low for a room
# full of WebSockets, hence NumberOfFiles.
build_plist() {
  local env_block=''
  if [ -n "$PORT_ARG" ]; then
    env_block="	<key>EnvironmentVariables</key>
	<dict>
		<key>PORT</key>
		<string>$PORT_ARG</string>
	</dict>"
  fi
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>$GAMENEST_LABEL</string>
	<key>ProgramArguments</key>
	<array>
		<string>/usr/bin/caffeinate</string>
		<string>-is</string>
		<string>$(xml_escape "$NODE_BIN")</string>
		<string>$(xml_escape "$REPO_ROOT/server.js")</string>
	</array>
	<key>WorkingDirectory</key>
	<string>$(xml_escape "$REPO_ROOT")</string>
$env_block
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<true/>
	<key>ThrottleInterval</key>
	<integer>10</integer>
	<key>ProcessType</key>
	<string>Interactive</string>
	<key>SoftResourceLimits</key>
	<dict>
		<key>NumberOfFiles</key>
		<integer>4096</integer>
	</dict>
	<key>StandardOutPath</key>
	<string>$(xml_escape "$OUT_LOG")</string>
	<key>StandardErrorPath</key>
	<string>$(xml_escape "$ERR_LOG")</string>
</dict>
</plist>
EOF
}

PLIST="$(build_plist)"

if ! lint="$(printf '%s\n' "$PLIST" | plutil -lint - 2>&1)"; then
  die "generated plist is invalid: $lint"
fi

firewall_hint() {
  local fw=/usr/libexec/ApplicationFirewall/socketfilterfw state
  if [ ! -x "$fw" ]; then return 0; fi
  state="$("$fw" --getglobalstate 2>/dev/null || true)"
  case "$state" in
    *'State = 1'*|*'State = 2'*) ;;
    *) return 0 ;;
  esac
  case "$("$fw" --getappblocked "$NODE_BIN" 2>/dev/null || true)" in
    *'is permitted'*) return 0 ;;
  esac
  info ''
  info 'The macOS firewall is on. Allow incoming connections to node once (needs an admin password):'
  info "  sudo $fw --add $(printf '%q' "$NODE_BIN")"
  info "  sudo $fw --unblockapp $(printf '%q' "$NODE_BIN")"
}

protected_folder_warning() {
  case "$REPO_ROOT/" in
    "$HOME/Desktop/"*|"$HOME/Documents/"*|"$HOME/Downloads/"*|"$HOME/Library/Mobile Documents/"*)
      info ''
      info "warning: $REPO_ROOT is in a folder macOS protects (Desktop, Documents, Downloads, iCloud)."
      info '         A LaunchAgent may be denied access there; if the server does not start, move the'
      info '         checkout (for example to ~/GameNest) and run this script again.'
      ;;
  esac
}

SHOWN_PORT="${PORT_ARG:-$DEFAULT_PORT}"

if [ "$DRY_RUN" = 1 ]; then
  info 'Dry run: nothing is changed. The LaunchAgent would be:'
  info "  plist:  $PLIST_PATH"
  info "  node:   $NODE_BIN"
  info "  folder: $REPO_ROOT"
  info "  logs:   $OUT_LOG"
  info "          $ERR_LOG"
  info 'Steps:'
  if job_loaded; then
    info "  launchctl bootout $LAUNCHD_TARGET   (replaces the loaded job)"
  fi
  info "  mkdir -p $LOG_DIR"
  info "  write $PLIST_PATH"
  info "  launchctl bootstrap $LAUNCHD_DOMAIN $PLIST_PATH"
  info 'Players would open:'
  print_urls "$SHOWN_PORT" >&2
  protected_folder_warning
  firewall_hint
  printf '%s\n' "$PLIST"
  exit 0
fi

mkdir -p "$LAUNCH_AGENTS_DIR" "$LOG_DIR"
if job_loaded; then
  info "Stopping the installed $GAMENEST_LABEL job..."
  launchctl bootout "$LAUNCHD_TARGET" 2>/dev/null || true
  wait_until_unloaded
fi

TMP_PLIST="$(mktemp "$LAUNCH_AGENTS_DIR/.$GAMENEST_LABEL.XXXXXX")"
trap 'rm -f "$TMP_PLIST"' EXIT
printf '%s\n' "$PLIST" > "$TMP_PLIST"
chmod 644 "$TMP_PLIST"
mv -f "$TMP_PLIST" "$PLIST_PATH"

# A job disabled earlier (launchctl disable) refuses to bootstrap; re-enable it.
launchctl enable "$LAUNCHD_TARGET" 2>/dev/null || true
attempt=1
until launchctl bootstrap "$LAUNCHD_DOMAIN" "$PLIST_PATH"; do
  if [ "$attempt" -ge 3 ]; then
    die "launchctl bootstrap failed (run this from a logged-in desktop session, not over SSH). Details: launchctl print $LAUNCHD_TARGET"
  fi
  attempt=$((attempt + 1))
  sleep 1
done

info "Installed $PLIST_PATH"
info "GameNest now starts at login and restarts within ~10 s if it stops."
info "Node: $NODE_BIN (run this script again after upgrading or removing that Node.js)"

port=''
i=0
while [ "$i" -lt 30 ]; do
  pid="$(job_pid)"
  if [ -n "$pid" ]; then
    port="$(listening_port "$pid")"
    if [ -n "$port" ]; then break; fi
  fi
  i=$((i + 1))
  sleep 0.5
done

info ''
if [ -n "$port" ]; then
  info 'GameNest is running. Players open:'
  print_urls "$port" >&2
else
  info "GameNest is not listening yet. Expected address (check the logs if it stays down):"
  print_urls "$SHOWN_PORT" >&2
fi
info ''
info "Logs:      $OUT_LOG"
info "           $ERR_LOG"
info "Status:    $SCRIPT_DIR/status.sh"
info "Uninstall: $SCRIPT_DIR/uninstall-launchd.sh"
protected_folder_warning
firewall_hint
