#!/bin/sh
# All-in-one installer for Discord Phoenix + Sunbird + Equicord repository on Linux and macOS.
# Installs Discord Phoenix + Sunbird and registers Sablinova/equicord-sunbird in repos.json
# so you can browse and add only the plugins you want inside Discord.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Sablinova/equicord-sunbird/main/scripts/install-all.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/Sablinova/equicord-sunbird/main/scripts/install-all.sh | sh -s -- --recommended
#   curl -fsSL https://raw.githubusercontent.com/Sablinova/equicord-sunbird/main/scripts/install-all.sh | sh -s -- --all
#   curl -fsSL https://raw.githubusercontent.com/Sablinova/equicord-sunbird/main/scripts/install-all.sh | sh -s -- --plugins-only
set -eu

REPO_SLUG="Sablinova/equicord-sunbird"
EXTERNAL_URL="https://github.com/${REPO_SLUG}/releases/latest/download/external.json"
SUNBIRD_INSTALL_URL="https://assets.sunbird.tools/plugins/install-discord.sh"

INSTALL_MODE="repo"
PLUGINS_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --recommended) INSTALL_MODE="recommended" ;;
    --all) INSTALL_MODE="all" ;;
    --plugins-only) PLUGINS_ONLY=1 ;;
    -h|--help)
      echo "Usage: install-all.sh [--recommended] [--all] [--plugins-only]"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

case "$(uname -s)" in
  Linux)
    DATA_HOME="${LIBDISCORD_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/discord-phoenix}"
    ;;
  Darwin)
    DATA_HOME="${LIBDISCORD_DATA_DIR:-$HOME/Library/Application Support/libdiscord}"
    ;;
  *)
    echo "Use scripts/gui-installer.ps1 on Windows." >&2
    exit 1
    ;;
esac

if [ "$PLUGINS_ONLY" -eq 0 ]; then
  echo "==> Installing / updating Discord Phoenix and Sunbird..."
  curl -fsSL "$SUNBIRD_INSTALL_URL" | sh
fi

SUNBIRD_HOME="${DATA_HOME}/sunbird"
PLUGINS_DIR="${SUNBIRD_HOME}/plugins"
mkdir -p "$PLUGINS_DIR"

if command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo "python3 is required to parse external.json and verify SHA-256 checksums." >&2
  exit 1
fi

echo "==> Registering ${REPO_SLUG} in ${SUNBIRD_HOME}/repos.json..."
"$PY" - "$EXTERNAL_URL" "$SUNBIRD_HOME" "$PLUGINS_DIR" "$INSTALL_MODE" <<'PY'
import hashlib
import json
import os
import sys
import urllib.request

external_url, sunbird_home, plugins_dir, install_mode = sys.argv[1:5]
overlap = {"clearURLs", "textReplace"}

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "equicord-sunbird-installer"})
    with urllib.request.urlopen(req) as resp:
        return resp.read()

repos_path = os.path.join(sunbird_home, "repos.json")
try:
    with open(repos_path, "r", encoding="utf-8") as f:
        repos = json.load(f)
    if not isinstance(repos, list):
        repos = []
except Exception:
    repos = []

if external_url not in repos:
    repos.append(external_url)
    with open(repos_path, "w", encoding="utf-8") as f:
        json.dump(repos, f, indent=2)
        f.write("\n")

if install_mode == "repo":
    print(f"Done! Registered {external_url} in {repos_path}.")
    print("Open Discord Phoenix -> Settings -> Sunbird -> Repositories to add the plugins you want.")
    sys.exit(0)

sources_path = os.path.join(sunbird_home, "plugin-sources.json")
try:
    with open(sources_path, "r", encoding="utf-8") as f:
        sources = json.load(f)
    if not isinstance(sources, dict):
        sources = {}
except Exception:
    sources = {}

items = json.loads(fetch(external_url).decode("utf-8"))
count = 0
for item in items:
    name = item["name"]
    if install_mode == "recommended" and name in overlap:
        continue
    data = fetch(item["url"])
    expected = item.get("sha256", "").lower()
    if expected:
        actual = hashlib.sha256(data).hexdigest().lower()
        if actual != expected:
            raise RuntimeError(f"SHA-256 mismatch for {name}: expected {expected}, got {actual}")
    with open(os.path.join(plugins_dir, f"{name}.js"), "wb") as f:
        f.write(data)
    sources[name] = external_url
    count += 1
    print(f"Installed {name}.js")

with open(sources_path, "w", encoding="utf-8") as f:
    json.dump(sources, f, indent=2)
    f.write("\n")

print(f"Done! Installed {count} plugin(s) into {plugins_dir}")
PY
