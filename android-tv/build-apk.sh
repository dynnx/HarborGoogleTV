#!/bin/sh
# Builds Pier for Google TV into build/android-tv.
#   android-tv/build-apk.sh            both files of a release
#   android-tv/build-apk.sh armv7      only the one nearly every TV takes
#   android-tv/build-apk.sh aarch64    only the 64-bit one
#
# Signing: set HARBOR_KEYSTORE (a .jks file) and HARBOR_KEYSTORE_PASSWORD_FILE.
# Without them the APK gets Android's debug key, which is fine for your own TV.
set -e
cd "$(dirname "$0")/.."
root=$(pwd)
out=$root/build/android-tv
stop() { echo "$*" >&2; exit 1; }

: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
[ -d "$ANDROID_HOME/ndk" ] || stop "The Android SDK with its NDK is needed. Set ANDROID_HOME to where it is."
: "${NDK_HOME:=$ANDROID_HOME/ndk/$(ls "$ANDROID_HOME/ndk" | sort -V | tail -1)}"
tools=$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)
# The frontend build runs out of memory with Node's usual limit.
: "${NODE_OPTIONS:=--max-old-space-size=10240}"
export ANDROID_HOME NDK_HOME NODE_OPTIONS

# Another pnpm than the one in package.json may refuse this project, so that one is fetched for this build.
want=$(sed -n 's/.*"packageManager": "\([^"+]*\).*/\1/p' package.json)
if [ "pnpm@$(pnpm -v 2>/dev/null)" != "$want" ]; then
  bin=$(mktemp -d)
  trap 'rm -rf "$bin"' EXIT
  printf '#!/bin/sh\nexec npx --yes %s "$@"\n' "$want" > "$bin/pnpm"
  chmod +x "$bin/pnpm"
  PATH=$bin:$PATH
  export PATH
fi

[ -d src-tauri/gen/android ] || pnpm android:init --ci
node android-tv/apply.mjs

targets=""
for t in ${@:-armv7 aarch64}; do targets="$targets --target $t"; done
apks=src-tauri/gen/android/app/build/outputs/apk
# Gradle can keep an earlier build's native library and pack that one again.
rm -rf src-tauri/gen/android/app/build build/android-tv
mkdir -p "$out"

# Keeps the folders of the computer it was built on out of the app.
paths="target.'cfg(target_os = \"android\")'.rustflags=[\"--remap-path-prefix=$root=harbor\",\"--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo\"]"
pnpm tauri android build --apk --split-per-abi $targets --ci -- --no-default-features --config "$paths"

sign() {
  [ -f "$1" ] || return 0
  if [ -n "$HARBOR_KEYSTORE" ]; then
    "$tools/apksigner" sign --ks "$HARBOR_KEYSTORE" --ks-pass "file:$HARBOR_KEYSTORE_PASSWORD_FILE" --out "$out/$2" "$1"
    rm -f "$out/$2.idsig"
  else
    cp "$1" "$out/$2"
  fi
  "$tools/apksigner" verify "$out/$2"
  echo "Built $out/$2"
}
sign "$apks/arm/release/app-arm-release.apk" Pier-GoogleTV.apk
sign "$apks/arm64/release/app-arm64-release.apk" Pier-GoogleTV-64bit.apk
[ -n "$(ls "$out")" ] || stop "The build left no APK behind."
