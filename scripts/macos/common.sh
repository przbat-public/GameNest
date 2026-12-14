# shellcheck shell=bash
# Shared settings and helpers for scripts/macos/*. Sourced (not run) by scripts that
# use `set -euo pipefail` and set SCRIPT_DIR first. Written for macOS's /bin/bash 3.2.

GAMENEST_LABEL='local.gamenest.server'
DEFAULT_PORT=3000
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd -P)"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$LAUNCH_AGENTS_DIR/$GAMENEST_LABEL.plist"
LOG_DIR="$HOME/Library/Logs/GameNest"
OUT_LOG="$LOG_DIR/server.out.log"
ERR_LOG="$LOG_DIR/server.err.log"
LAUNCHD_DOMAIN="gui/$(id -u)"
LAUNCHD_TARGET="$LAUNCHD_DOMAIN/$GAMENEST_LABEL"

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

info() {
  printf '%s\n' "$*" >&2
}

require_macos() {
  if [ "$(uname -s)" != Darwin ]; then
    die 'these scripts are for macOS (launchd, caffeinate)'
  fi
}

# Under sudo HOME is still the user's, so the plist and log folder would end up
# root-owned in the user's Library (the job could not write its logs) while
# launchctl targets gui/0. The LaunchAgent (the macOS service that starts GameNest
# after login) belongs to the logged-in user.
refuse_root() {
  if [ "$(id -u)" = 0 ]; then
    die 'do not run this with sudo or as root: the LaunchAgent belongs to your user account. Run it again without sudo.'
  fi
}

# Prints the absolute path of the real node binary. Version managers (Volta, asdf,
# nodenv...) put a shim on PATH that needs the login shell's environment, which
# launchd does not provide, so node itself is asked where its binary is.
# $1: optional node to start from (default: node on PATH, then common install places).
resolve_node() {
  local candidate="${1:-}" real
  if [ -z "$candidate" ]; then
    candidate="$(command -v node 2>/dev/null || true)"
  fi
  if [ -z "$candidate" ]; then
    for candidate in "$HOME/.volta/bin/node" /opt/homebrew/bin/node /usr/local/bin/node ''; do
      if [ -n "$candidate" ] && [ -x "$candidate" ]; then break; fi
    done
  fi
  if [ -z "$candidate" ]; then
    die 'node not found: install Node.js 18 or newer (or pass --node /path/to/node)'
  fi
  real="$("$candidate" -p 'process.execPath' 2>/dev/null)" || die "could not run $candidate"
  if [ ! -x "$real" ]; then
    die "node binary not found at $real"
  fi
  if ! "$real" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)'; then
    die "Node.js 18 or newer is required ($real is $("$real" -v))"
  fi
  printf '%s\n' "$real"
}

# IPv4 addresses other devices on the local network (LAN) can reach (no loopback,
# VPN (virtual private network) tunnels or point-to-point /32 links). A bridge counts
# only as the Mac's own Internet Sharing hotspot: a private address and a physical
# member (en*, ap*). That leaves out the NAT (network address translation) bridges
# of virtual machines (vmenet* members only) and the Thunderbolt Bridge's
# self-assigned 169.254 address.
lan_ips() {
  ifconfig 2>/dev/null | awk '
    function flush_bridge() {
      if (shared) printf "%s", bridge_ips
      bridge_ips = ""
      shared = 0
    }
    /^[^ \t]/ { flush_bridge(); iface = $1; sub(/:$/, "", iface); next }
    iface ~ /^bridge/ {
      if ($1 == "member:" && $2 !~ /^vmenet/) shared = 1
      if ($1 == "inet" && $4 != "0xffffffff" && $2 ~ /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/) bridge_ips = bridge_ips $2 "\n"
      next
    }
    $1 == "inet" && $4 != "0xffffffff" && iface !~ /^(lo|utun|ipsec|ppp|gif|stf|awdl|llw|anpi|vmenet)/ { print $2 }
    END { flush_bridge() }
  ' || true
}

# Prints the addresses players can open for port $1.
print_urls() {
  local port="$1" ip host found=0
  for ip in $(lan_ips); do
    printf '  http://%s:%s\n' "$ip" "$port"
    found=1
  done
  host="$(scutil --get LocalHostName 2>/dev/null || true)"
  if [ -n "$host" ]; then
    printf '  http://%s.local:%s   (Apple devices; Android may need the numeric address)\n' "$host" "$port"
  fi
  if [ "$found" = 0 ]; then
    printf '  http://localhost:%s   (no local network address found: is Wi-Fi or Ethernet connected?)\n' "$port"
  fi
}

job_loaded() {
  launchctl print "$LAUNCHD_TARGET" >/dev/null 2>&1
}

# Process id (PID) of the running job (the caffeinate wrapper around node), or nothing.
job_pid() {
  launchctl print "$LAUNCHD_TARGET" 2>/dev/null | awk '$1 == "pid" && $2 == "=" { print $3; exit }' || true
}

# TCP port that process $1 or one of its children (node under caffeinate) listens on.
listening_port() {
  local pids="$1" child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do
    pids="$pids,$child"
  done
  lsof -nP -a -p "$pids" -iTCP -sTCP:LISTEN -Fn 2>/dev/null | sed -n 's/^n.*:\([0-9][0-9]*\)$/\1/p' | head -n 1 || true
}

# Waits until launchd has fully removed the job (bootout finishes asynchronously).
wait_until_unloaded() {
  local i=0
  while job_loaded; do
    i=$((i + 1))
    if [ "$i" -gt 75 ]; then
      die "launchd did not stop $GAMENEST_LABEL within 15 s"
    fi
    sleep 0.2
  done
}
