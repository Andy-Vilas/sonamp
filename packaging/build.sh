#!/usr/bin/env bash
# Makes dist/sonamp-<version>-linux-x64.tar.gz: Electron and Sonamp together, nothing to install first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
name=sonamp-$(node -p 'require("./package.json").version')-linux-x64
mkdir -p dist; work=$(mktemp -d dist/.work-XXXXXX); trap 'rm -rf -- "$work"' EXIT
mkdir "$work/$name"; app=$work/$name/app
cp -rl node_modules/electron/dist "$app"   # links: takes no space
mv "$app/electron" "$app/sonamp"; rm -f "$app/resources/default_app.asar"
find "$app/locales" -type f ! -name 'en-US*' -delete
mkdir "$app/resources/app"
cp -r main.js preload.js updater.js package.json sonos renderer skins icons LICENSE LICENSE.soranix "$app/resources/app/"
cp packaging/install.sh README.md "$work/$name/"; chmod +x "$work/$name/install.sh"
tar -C "$work" --owner=0 --group=0 -czf "$PWD/$work/out.tar.gz" "$name"
mv "$work/out.tar.gz" "dist/$name.tar.gz"   # only a finished one
(cd dist && sha256sum "$name.tar.gz" > "$name.tar.gz.sha256")
ls -lh "dist/$name.tar.gz"
