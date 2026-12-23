#!/usr/bin/env bash
# Installs Sonamp for the current user only. Run again to update; --uninstall removes it (settings stay).
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
data=${XDG_DATA_HOME:-$HOME/.local/share}
dest=$data/sonamp-app; bin=$HOME/.local/bin/sonamp
desktop=$data/applications/sonamp.desktop; icons=$data/icons/hicolor
# the menus remember icons: tell them to look again (each only where it exists)
refresh() {
  touch "$icons" 2>/dev/null || true
  if command -v update-desktop-database >/dev/null; then update-desktop-database -q "$data/applications" || true; fi
  if command -v kbuildsycoca6 >/dev/null; then kbuildsycoca6 >/dev/null 2>&1 || true; fi
}
[ "$(id -u)" -ne 0 ] || { echo "Run this as yourself, without sudo."; exit 1; }
if [ "${1:-}" = --uninstall ]; then
  rm -rf -- "$dest" "$dest.new"; rm -f -- "$bin" "$desktop" "$icons"/{scalable,48x48,128x128,256x256}/apps/sonamp.{svg,png}; refresh; echo "Sonamp removed."; exit 0
fi
[ -x "$here/app/sonamp" ] || { echo "Run this from the unpacked Sonamp folder."; exit 1; }
mkdir -p "$data/applications" "$icons"/{scalable,48x48,128x128,256x256}/apps "$(dirname "$bin")"
rm -rf -- "$dest.new"; cp -rl "$here/app" "$dest.new" 2>/dev/null || { rm -rf -- "$dest.new"; cp -r "$here/app" "$dest.new"; }
# Ubuntu's sandbox helper was given to root by hand: keep it while it is the same file
if [ -u "$dest/chrome-sandbox" ] && cmp -s "$dest/chrome-sandbox" "$dest.new/chrome-sandbox"; then mv -f "$dest/chrome-sandbox" "$dest.new/chrome-sandbox"; fi
rm -rf -- "$dest"; mv "$dest.new" "$dest"
cp "$dest/resources/app/icons/sonamp.svg" "$icons/scalable/apps/"
for z in 48 128 256; do cp "$dest/resources/app/icons/sonamp-$z.png" "$icons/${z}x$z/apps/sonamp.png"; done
ln -sfn "$dest/sonamp" "$bin"
cat > "$desktop" <<D
[Desktop Entry]
Type=Application
Name=Sonamp
Comment=Winamp-style controller for Sonos speakers
Exec="$dest/sonamp"
Icon=$dest/resources/app/icons/sonamp-256.png
Terminal=false
Categories=AudioVideo;Audio;Player;
StartupWMClass=sonamp
D
refresh
echo "Installed. Open Sonamp from the app menu, or run: $bin"
