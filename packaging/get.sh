#!/usr/bin/env bash
# Downloads the newest Sonamp and installs it for the current user:
#   curl -fsSL https://raw.githubusercontent.com/Andy-Vilas/sonamp/main/packaging/get.sh | bash
set -euo pipefail
main() {
  local repo=https://github.com/Andy-Vilas/sonamp latest version name
  [ "$(uname -m)" = x86_64 ] || { echo "Sonamp needs a 64-bit x86 computer."; exit 1; }
  latest=$(curl -fsSL -o /dev/null -w '%{url_effective}' "$repo/releases/latest"); version=${latest##*/v}
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "No release found."; exit 1; }
  name=sonamp-$version-linux-x64
  work=$(mktemp -d); trap 'rm -rf -- "$work"' EXIT; cd "$work"
  echo "Downloading Sonamp $version..."
  curl -fL --progress-bar -O "$repo/releases/download/v$version/$name.tar.gz"
  curl -fsSL -O "$repo/releases/download/v$version/$name.tar.gz.sha256"
  sha256sum --quiet -c "$name.tar.gz.sha256"
  tar xzf "$name.tar.gz"; "./$name/install.sh"
}
main
