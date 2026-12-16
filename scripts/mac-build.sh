#!/bin/bash
# Builds "Harbor Plus" for this Mac: the desktop app with this fork's additions, under its own
# name and bundle id, so it sits beside the official Harbor instead of replacing it.
#
#   scripts/mac-build.sh             build build-mac/Harbor Plus.app
#   scripts/mac-build.sh --install   and put it in /Applications (a running copy is asked to quit)
#   scripts/mac-build.sh --check     build build-mac/Harbor Plus Check.app, a test build with its own
#                                    data that a script can ask questions (src-tauri/src/check_door.rs)
#
# The first run builds the pinned mpv into build-mac/mpv (needs Homebrew).
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
work="$root/build-mac"
target=aarch64-apple-darwin
[ "$(uname -m)" = x86_64 ] && target=x86_64-apple-darwin
mkdir -p "$work"

[ -f "$work/mpv/lib/libmpv.dylib" ] || bash scripts/macos-build-libmpv.sh "$work/mpv"
export PKG_CONFIG_PATH="$work/mpv/lib/pkgconfig:$(brew --prefix)/lib/pkgconfig:$(brew --prefix libarchive)/lib/pkgconfig"
export HARBOR_MACOS_HIGHEST_MINIMUM="${HARBOR_MACOS_HIGHEST_MINIMUM:-$(sw_vers -productVersion | cut -d. -f1)}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=10240}"
# A vendored library still asks for an older cmake than Homebrew's.
if [ ! -x "$work/tools/bin/cmake" ]; then
  python3 -m venv "$work/tools"
  "$work/tools/bin/pip" install --quiet 'cmake<4'
fi
export CMAKE="$work/tools/bin/cmake" PATH="$work/tools/bin:$PATH"
pnpm() { npx --yes pnpm@11.9.0 "$@"; }

[ -d node_modules ] || pnpm install --frozen-lockfile
ls src-tauri/fonts/*.ttf >/dev/null 2>&1 || node scripts/fetch-fonts.mjs
[ -f "src-tauri/binaries/yt-dlp-$target" ] || node scripts/fetch-binaries.mjs
# The extension runtime and the game engine come from an installed Harbor of the same version when
# there is one; `node scripts/capstan-stage.mjs` and tools/pokemon-engine build them from source.
official=/Applications/Harbor.app/Contents/Resources/resources
for part in capstan pokemon-engine; do
  if [ "$(ls "src-tauri/resources/$part" | wc -l)" -eq 0 ] && [ -d "$official/$part" ]; then
    cp -R "$official/$part/." "src-tauri/resources/$part/"
    chmod -R u+w "src-tauri/resources/$part" # read-only files stop the bundler
  fi
done

# A stable signature keeps macOS permissions between builds.
if [ -z "${APPLE_SIGNING_IDENTITY:-}" ]; then
  APPLE_SIGNING_IDENTITY="$(security find-identity -v -p codesigning | awk -F'"' '/Apple Development/ {print $2; exit}')"
fi
[ -n "$APPLE_SIGNING_IDENTITY" ] && export APPLE_SIGNING_IDENTITY || unset APPLE_SIGNING_IDENTITY

python3 scripts/macos-bundle-libmpv.py prepare --frameworks "$work/frameworks" --config "$work/frameworks.json" --target "$target"
export HARBOR_MACOS_FRAMEWORKS_DIR="$work/frameworks" HARBOR_MACOS_LIB_DIR="$work/frameworks/link"
# No build path (with the user's name in it) inside the app.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$root=harbor --remap-path-prefix=$HOME/.cargo=cargo"

name="Harbor Plus"
extra=()
if [ "${1:-}" = --check ]; then
  name="Harbor Plus Check"
  extra=(--features check --config '{"productName":"Harbor Plus Check","identifier":"io.github.dynnx.harborplus.check"}')
fi
pnpm tauri build --target "$target" --bundles app --config "$work/frameworks.json" \
  --config src-tauri/tauri.mac-plus.conf.json ${extra[@]+"${extra[@]}"}

built="$root/src-tauri/target/$target/release/bundle/macos/$name.app"
codesign --verify --deep --strict "$built"
rm -rf "$work/$name.app"
mv "$built" "$work/$name.app" # one copy, so Spotlight shows one app
echo "Built $work/$name.app"

if [ "${1:-}" = --install ]; then
  osascript -e 'tell application id "io.github.dynnx.harborplus" to quit' 2>/dev/null || true
  for _ in $(seq 20); do pgrep -f "/Applications/Harbor Plus.app/Contents/MacOS/harbor" >/dev/null || break; sleep 0.5; done
  rm -rf "/Applications/Harbor Plus.app"
  mv "$work/Harbor Plus.app" /Applications/
  echo "Installed /Applications/Harbor Plus.app"
fi
