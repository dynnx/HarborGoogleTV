#!/bin/bash
# Puts Harbor on a Google TV or Android TV from a Mac or Linux computer, or updates it.
#   ./install.sh               find the TV, download the newest Harbor, install it, open it
#   ./install.sh 192.168.1.20:41234   use this address instead of searching
#   ./install.sh --apk FILE    install this file instead of downloading
# Nothing is built here, so it also runs on its own:
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/dynnx/HarborGoogleTV/google-tv/install.sh)"
RELEASE=https://github.com/dynnx/HarborGoogleTV/releases/latest/download
PACKAGE=app.harbor
say() { printf '\033[33m==>\033[0m %s\n' "$1"; }
stop() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; shift; for line in "$@"; do printf '  %s\n' "$line" >&2; done; exit 1; }
ask() { printf '%s' "$1" >&2; read -r answer </dev/tty || stop "This needs a Terminal window to type in."; printf '%s' "$answer"; }

address=""; apk=""
while [ $# -gt 0 ]; do
  case "$1" in
    --apk) apk=$2; [ -f "$apk" ] || stop "No file at: $apk"; shift 2 ;;
    -h|--help) echo "Usage: install.sh [address:port] [--apk FILE]"; exit 0 ;;
    -*) stop "Unknown option: $1" ;;
    *) address=$1; shift ;;
  esac
done

work=$(mktemp -d) || stop "Couldn't make a temporary folder."
trap 'rm -rf "$work"' EXIT

# 1. adb, Google's tool for talking to Android devices
ADB=$(command -v adb)
for place in "$HOME/Library/Android/sdk/platform-tools/adb" "$HOME/Android/Sdk/platform-tools/adb"; do
  [ -z "$ADB" ] && [ -x "$place" ] && ADB=$place
done
if [ -z "$ADB" ]; then
  case "$(uname -s)" in
    Darwin) system=darwin ;;
    Linux) system=linux ;;
    *) stop "This script is for Mac and Linux." "On Windows, use the Downloader way in the README." ;;
  esac
  say "Getting adb from Google (used once, not kept)"
  curl -fsSL -o "$work/adb.zip" "https://dl.google.com/android/repository/platform-tools-latest-$system.zip" \
    && unzip -q "$work/adb.zip" -d "$work" || stop "Couldn't download adb." "Check the internet connection and try again."
  ADB=$work/platform-tools/adb
  trap '"$ADB" kill-server >/dev/null 2>&1; rm -rf "$work"' EXIT
fi
"$ADB" start-server >/dev/null 2>&1

# 2. The TV
ready() { "$ADB" devices | awk 'NR > 1 && $2 == "device" { print $1 }'; }
nearby() { "$ADB" mdns services 2>/dev/null | awk -v kind="$1" 'index($0, kind) { print $NF }' | sort -u; }
steps() {
  cat >&2 <<'TEXT'

  On the TV, once:
  1. Settings > System > About: press OK on "Android TV OS build" seven times.
  2. Settings > System > Developer options: turn on "Wireless debugging".
     (No such entry? Turn on "USB debugging" and use the TV's address with :5555.)
  The TV and this computer have to be on the same Wi-Fi.

TEXT
}

if [ -n "$address" ]; then
  "$ADB" connect "$address" >/dev/null 2>&1
elif [ -z "$(ready)" ]; then
  say "Looking for your TV"
  for _ in 1 2 3 4 5; do
    for found in $(nearby _adb-tls-connect) $(nearby _adb._tcp); do "$ADB" connect "$found" >/dev/null 2>&1; done
    [ -n "$(ready)" ] && break
    sleep 1
  done
fi

if [ -z "$(ready)" ]; then
  say "This computer and the TV haven't met yet"
  steps
  echo "  Then open \"Wireless debugging\" on the TV and choose \"Pair device with pairing code\"." >&2
  echo >&2
  pair=$(ask "  Address under the code, like 192.168.1.20:37123: ")
  code=$(ask "  The six-digit code: ")
  "$ADB" pair "$pair" "$code" >/dev/null 2>&1 || stop "Pairing didn't work." \
    "The code changes each time: open \"Pair device with pairing code\" again and rerun this."
  for _ in 1 2 3 4 5 6; do
    for found in $(nearby _adb-tls-connect); do "$ADB" connect "$found" >/dev/null 2>&1; done
    [ -n "$(ready)" ] && break
    sleep 1
  done
  if [ -z "$(ready)" ]; then
    main=$(ask "  Paired. Address at the top of the Wireless debugging page: ")
    "$ADB" connect "$main" >/dev/null 2>&1
  fi
fi

tvs=$(ready)
[ -n "$address" ] && tvs=$(printf '%s\n' "$tvs" | grep -Fx "$address")
[ -n "$tvs" ] || stop "No TV answered." "Is it awake and on the same Wi-Fi?" \
  "Turn Wireless debugging off and on, then run this again."
name_of() { "$ADB" -s "$1" shell getprop ro.product.model </dev/null 2>/dev/null | tr -d '\r'; }
tv=$(printf '%s\n' "$tvs" | head -1)
if [ "$(printf '%s\n' "$tvs" | wc -l)" -gt 1 ]; then
  say "Which one?"
  i=0; while read -r each; do i=$((i + 1)); echo "  $i) $(name_of "$each") ($each)" >&2; done <<< "$tvs"
  pick=$(ask "  Number [1]: "); tv=$(printf '%s\n' "$tvs" | sed -n "${pick:-1}p")
  [ -n "$tv" ] || stop "That isn't one of the numbers."
fi

# 3. Harbor
if [ -z "$apk" ]; then
  file=HarborGoogleTV.apk
  # Nearly every TV runs 32-bit apps; the few that don't need the other file.
  "$ADB" -s "$tv" shell getprop ro.product.cpu.abilist </dev/null | grep -q armeabi-v7a || file=HarborGoogleTV-64bit.apk
  say "Downloading Harbor (about 110 MB)"
  apk=$work/$file
  curl -fL --progress-bar -o "$apk" "$RELEASE/$file" || stop "The download failed." "Check the internet connection and try again."
fi

say "Installing on $(name_of "$tv")"
result=$("$ADB" -s "$tv" install -r "$apk" 2>&1 </dev/null)
case "$result" in
  *Success*) ;;
  *INSTALL_FAILED_UPDATE_INCOMPATIBLE*|*signatures\ do\ not\ match*)
    stop "The TV has a Harbor from somewhere else, and Android won't replace it." \
      "Uninstall that one on the TV, then run this again. Its settings go with it." ;;
  *INSUFFICIENT_STORAGE*) stop "The TV is out of space." "Remove an app you don't use, then run this again." ;;
  *NO_MATCHING_ABIS*) stop "Harbor doesn't run on this TV's chip." ;;
  *) stop "Couldn't install." "$(printf '%s' "$result" | tail -1)" ;;
esac
if "$ADB" -s "$tv" shell monkey -p $PACKAGE -c android.intent.category.LEANBACK_LAUNCHER 1 </dev/null >/dev/null 2>&1; then
  say "Done. Harbor is open on your TV."
else
  say "Done. Harbor is with the other apps on your TV."
fi
