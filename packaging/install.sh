#!/usr/bin/env bash
# Installs Sonamp for the current user only. Run again to update; --uninstall removes it (settings stay).
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
data=${XDG_DATA_HOME:-$HOME/.local/share}
dest=$data/sonamp-app; bin=$HOME/.local/bin/sonamp
desktop=$data/applications/sonamp.desktop; icon=$data/icons/hicolor/scalable/apps/sonamp.svg
[ "$(id -u)" -ne 0 ] || { echo "Run this as yourself, without sudo."; exit 1; }
if [ "${1:-}" = --uninstall ]; then
  rm -rf -- "$dest" "$dest.new"; rm -f -- "$bin" "$desktop" "$icon"; echo "Sonamp removed."; exit 0
fi
[ -x "$here/app/sonamp" ] || { echo "Run this from the unpacked Sonamp folder."; exit 1; }
mkdir -p "$data/applications" "$(dirname "$icon")" "$(dirname "$bin")"
rm -rf -- "$dest.new"; cp -rl "$here/app" "$dest.new" 2>/dev/null || { rm -rf -- "$dest.new"; cp -r "$here/app" "$dest.new"; }
rm -rf -- "$dest"; mv "$dest.new" "$dest"
cp "$here/sonamp.svg" "$icon"; ln -sfn "$dest/sonamp" "$bin"
cat > "$desktop" <<D
[Desktop Entry]
Type=Application
Name=Sonamp
Comment=Winamp-style controller for Sonos speakers
Exec="$dest/sonamp"
Icon=sonamp
Terminal=false
Categories=AudioVideo;Audio;Player;
StartupWMClass=sonamp
D
command -v update-desktop-database >/dev/null && update-desktop-database -q "$data/applications" || true
echo "Installed. Open Sonamp from the app menu, or run: $bin"
