#!/bin/zsh
# Makes a release of Harbor for Google TV on GitHub.
#
#   scripts/release.sh beta   [version] [--notes-file FILE] [--dry-run]   # pre-release vX.Y.Z-beta.N
#   scripts/release.sh public [version] [--notes-file FILE] [--dry-run]   # release vX.Y.Z, marked latest
#
# beta:   the next beta of the current version (1.3.0-beta.1 -> 1.3.0-beta.2), or 1.(minor+1).0-beta.1 after a public one.
# public: the current beta without its suffix (1.3.0-beta.2 -> 1.3.0), or the next patch after a public one.
# It bumps the version and versionCode, builds both APKs signed with the release key (android-tv/build-apk.sh),
# commits the bump, pushes, and makes the GitHub release. The app reads releases itself (Settings > Interface > Updates).
# Without --dry-run it only runs with HARBOR_RELEASE_OK=1 set, so nothing releases by accident.
set -euo pipefail
cd "$(dirname "$0")/.."

repo=dynnx/HarborGoogleTV
remote=mine
conf=src-tauri/tauri.android.conf.json
assets=(build/android-tv/HarborGoogleTV.apk build/android-tv/HarborGoogleTV-64bit.apk)
keys=$HOME/.android/harbor-google-tv

usage() { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
die() { print -u2 "release: $*"; exit 1; }

channel="" wanted="" dry=0 notes_file=""
while (( $# )); do
  case $1 in
    beta|public) channel=$1 ;;
    --dry-run) dry=1 ;;
    --notes-file) shift; notes_file=${1:-} ;;
    -h|--help) usage ;;
    [0-9]*) wanted=$1 ;;
    *) usage ;;
  esac
  shift
done
[[ -n $channel ]] || usage
if (( ! dry )) && [[ ${HARBOR_RELEASE_OK:-} != 1 ]]; then
  die "refusing to release without HARBOR_RELEASE_OK=1 (or try --dry-run)"
fi

# Prints a step; runs it unless this is a dry run.
run() {
  print -r -- "+ ${(j: :)${(q-)@}}"
  (( dry )) || "$@"
}

# --- Versions -------------------------------------------------------------------------------------------------------
current=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' $conf | head -1)
code=$(sed -n 's/^ *"versionCode": \([0-9]*\).*/\1/p' $conf | head -1)
[[ -n $current ]] || die "no version in $conf"

pattern='^([0-9]+)\.([0-9]+)\.([0-9]+)(-beta\.([0-9]+))?$'
# A sortable key: betas sort before the public version of the same number.
vkey() {
  [[ $1 =~ $pattern ]] || die "not a version: $1"
  printf '%06d.%06d.%06d.%06d' $match[1] $match[2] $match[3] ${match[5]:-999999}
}
[[ $current =~ $pattern ]] || die "current version '$current' is not X.Y.Z or X.Y.Z-beta.N"
major=$match[1] minor=$match[2] patch=$match[3] betan=${match[5]:-}
# Before versionCode was set by hand, Tauri derived it as major*1000000 + minor*1000 + patch.
[[ -n $code ]] || code=$((major * 1000000 + minor * 1000 + patch))

if [[ -n $wanted ]]; then
  next=$wanted
  [[ $next =~ $pattern ]] || die "not a version: $next"
  [[ $channel == beta && -z ${match[5]:-} ]] && die "a beta version needs -beta.N"
  [[ $channel == public && -n ${match[5]:-} ]] && die "a public version has no -beta suffix"
elif [[ $channel == beta ]]; then
  if [[ -n $betan ]]; then next="$major.$minor.$patch-beta.$((betan + 1))"; else next="$major.$((minor + 1)).0-beta.1"; fi
else
  if [[ -n $betan ]]; then next="$major.$minor.$patch"; else next="$major.$minor.$((patch + 1))"; fi
fi
[[ $(vkey $next) > $(vkey $current) ]] || die "$next is not newer than $current"
[[ $next =~ $pattern ]]
(( match[2] < 100 && match[3] < 100 && ${match[5]:-0} < 99 )) || die "$next does not fit the versionCode scheme"
# Android refuses an update whose versionCode is lower, so it climbs with every release:
# beta N of X.Y.Z is ...N, the public X.Y.Z is ...99.
next_code=$((match[1] * 1000000 + match[2] * 10000 + match[3] * 100 + ${match[5]:-99}))
(( next_code > code )) || die "versionCode $next_code is not above $code"
tag="v$next"

print "Harbor for Google TV: $current (versionCode $code) -> $next (versionCode $next_code), $channel"

# --- Checks ---------------------------------------------------------------------------------------------------------
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && die "tag $tag already exists"
[[ -f $keys/release.jks && -f $keys/password.txt ]] || die "the release key is not in $keys"
if ! git diff --quiet HEAD -- || [[ -n $(git ls-files --others --exclude-standard) ]]; then
  if (( dry )); then print "warning: the working tree has changes; a real release refuses (ALLOW_DIRTY=1 overrides)"
  elif [[ ${ALLOW_DIRTY:-} != 1 ]]; then die "the working tree has uncommitted changes; commit them first (or ALLOW_DIRTY=1)"; fi
fi
branch=$(git branch --show-current)
[[ $branch == main ]] || print "warning: releasing from branch '$branch', not main"

# --- Notes ----------------------------------------------------------------------------------------------------------
notes=$(mktemp -t harbor-notes)
trap 'rm -f "$notes"' EXIT
if [[ -n $notes_file ]]; then
  cp "$notes_file" "$notes"
else
  last=$(git describe --tags --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' 2>/dev/null || true)
  git log --no-merges --format='- %s' ${last:+$last..}HEAD | head -40 > "$notes"
  [[ -s $notes ]] || print "Small fixes." > "$notes"
fi
print "Notes:"; sed 's/^/  /' "$notes"

# --- Bump, build ----------------------------------------------------------------------------------------------------
# The full version (with -beta.N) is Android's versionName and what the app compares; package.json feeds
# __APP_VERSION__, which the app shows before the native side answers.
bump() {
  python3 -I - "$conf" package.json "$next" "$next_code" <<'PY'
import re, sys
conf, pkg, version, code = sys.argv[1:]
text = open(conf).read()
text = re.sub(r'^  "version": "[^"]*",$', f'  "version": "{version}",', text, count=1, flags=re.M)
if re.search(r'"versionCode": \d+', text):
    text = re.sub(r'"versionCode": \d+', f'"versionCode": {code}', text, count=1)
else:
    text, n = re.subn(r'("minSdkVersion": \d+)', rf'\1,\n      "versionCode": {code}', text, count=1)
    if n != 1: sys.exit("no android block to put versionCode in")
open(conf, "w").write(text)
text = open(pkg).read()
open(pkg, "w").write(re.sub(r'^  "version": "[^"]*",$', f'  "version": "{version}",', text, count=1, flags=re.M))
PY
  grep -q "\"version\": \"$next\"" $conf || die "could not set the version in $conf"
}
run bump
[[ -f build-tools-local/env.sh ]] && . build-tools-local/env.sh
run env HARBOR_KEYSTORE="$keys/release.jks" HARBOR_KEYSTORE_PASSWORD_FILE="$keys/password.txt" android-tv/build-apk.sh

# Both files must exist, be new, carry the new version and be signed with the release key.
check_apks() {
  local tools=$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)
  local want=$("$tools/apksigner" verify --print-certs "${assets[1]}" | sed -n 's/.*SHA-256 digest: //p' | head -1)
  local apk badging cert
  for apk in $assets; do
    [[ -f $apk && $apk -nt $conf ]] || die "$apk was not built"
    # Read it whole first: grep -q stopping early counts as a failure under pipefail.
    badging=$("$tools/aapt2" dump badging "$apk")
    [[ $badging == *"versionName='$next'"* ]] || die "$apk is not version $next"
    [[ $("$tools/apksigner" verify --print-certs "$apk" | sed -n 's/.*SHA-256 digest: //p' | head -1) == "$want" ]] ||
      die "$apk is signed with a different key"
  done
  cert=$("${JAVA_HOME:+$JAVA_HOME/bin/}keytool" -list -keystore "$keys/release.jks" -storepass:file "$keys/password.txt" -v 2>/dev/null | tr -d ':' | tr 'A-F' 'a-f')
  [[ $cert == *"$want"* ]] || die "the APKs are not signed with $keys/release.jks"
}
run check_apks

# --- Commit, push, release ------------------------------------------------------------------------------------------
run git add -- $conf package.json
run git commit -m "Release $tag"
run git push $remote HEAD
if [[ $channel == beta ]]; then flags=(--prerelease --latest=false); else flags=(--latest); fi
title="Harbor for Google TV $next"
[[ $channel == beta ]] && title="$title (beta)"
run gh release create "$tag" $assets --repo "$repo" --target "$branch" --title "$title" --notes-file "$notes" $flags
(( dry )) && print "Dry run: nothing was changed." || print "Released $tag: https://github.com/$repo/releases/tag/$tag"
