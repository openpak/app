#!/bin/bash
set -eu
cd "$(dirname "$0")"
python3 -c 'import sys; assert sys.version_info >= (3,12)'
gh auth status --hostname github.com >/dev/null 2>&1
root="$HOME/.local/opt/openpak-community-builds"
bin="$HOME/.local/bin/openpak-community-update"
units="$HOME/.config/systemd/user"
entry="$HOME/.local/share/applications/org.openpak.community.desktop"
test -x "$HOME/.local/opt/openpak-community/openpak-community"
test -f "$entry"
mkdir -p "$units" "$(dirname "$bin")" "$root"
if ! test -f "$root/state.json"; then
  [[ "$1" =~ ^[0-9]+$ ]]
  printf '{"active":0,"floor":%d}\n' "$1" > "$root/state.json"
fi
install -m755 community_update.py "$bin"
install -m644 openpak-community-update.{service,timer} "$units/"
if ! test -f "$root/original.desktop"; then cp "$entry" "$root/original.desktop"; fi
sed -i "s|^Exec=.*|Exec=\"$bin\" launch|" "$entry"
systemctl --user daemon-reload
systemctl --user enable --now openpak-community-update.timer
