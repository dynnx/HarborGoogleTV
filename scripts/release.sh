#!/bin/zsh
# Makes a release of Pier for Google TV on GitHub.
#
#   scripts/release.sh beta   [version] [--notes-file FILE] [--dry-run]   # pre-release vX.Y.Z-beta.N
#   scripts/release.sh public [version] [--notes-file FILE] [--dry-run]   # release vX.Y.Z, marked latest
#     --prepare     only set the version and build the files; nothing is committed or leaves this computer
#     --prepared    publish the files --prepare made (and you tested) instead of building again
#
# beta:   the next beta of the current version (1.3.0-beta.1 -> 1.3.0-beta.2), or 1.(minor+1).0-beta.1 after a public one.
# public: the current beta without its suffix (1.3.0-beta.2 -> 1.3.0), or the next patch after a public one.
# It bumps the version and versionCode, builds both APKs signed with the release key (android-tv/build-apk.sh) and
# copies them to the file names that installed copies up to 1.3.2 download.
# Then it commits the bump, pushes only the tag, makes the GitHub release, and pushes the branch last, so the README
# never links to a file that isn't there yet. The app reads releases itself (Settings > Interface > Updates).
# Publishing needs HARBOR_RELEASE_OK=1, so nothing releases by accident. --dry-run prints every step and changes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

repo=dynnx/pier-google-tv
remote=mine
conf=src-tauri/tauri.android.conf.json
branch=google-tv
out=build/android-tv
apks=($out/Pier-GoogleTV.apk $out/Pier-GoogleTV-64bit.apk)
old_names=($out/HarborGoogleTV.apk $out/HarborGoogleTV-64bit.apk)
keys=$HOME/.android/harbor-google-tv

usage() { sed -n '2,15p' scripts/release.sh | sed 's/^# \{0,1\}//'; exit 2; }
die() { print -u2 "release: $*"; exit 1; }

channel="" wanted="" dry=0 stage=all notes_file=""
while (( $# )); do
  case $1 in
    beta|public) channel=$1 ;;
    --dry-run) dry=1 ;;
    --prepare) stage=prepare ;;
    --prepared) stage=publish ;;
    --notes-file) shift; notes_file=${1:-} ;;
    -h|--help) usage ;;
    [0-9]*) wanted=$1 ;;
    *) usage ;;
  esac
  shift
done
[[ -n $channel ]] || usage
if (( ! dry )) && [[ $stage != prepare && ${HARBOR_RELEASE_OK:-} != 1 ]]; then
  die "refusing to release without HARBOR_RELEASE_OK=1 (or try --prepare or --dry-run)"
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
if [[ $stage == publish ]]; then
  [[ -n $wanted ]] || die "--prepared needs the version, like: public $current --prepared"
  [[ $next == $current ]] || die "$conf says $current, not $next: run --prepare first"
else
  # The same version again is a rebuild of one that was prepared before.
  [[ $next == $current || $(vkey $next) > $(vkey $current) ]] || die "$next is not newer than $current"
fi
[[ $next =~ $pattern ]]
(( match[2] < 100 && match[3] < 100 && ${match[5]:-0} < 99 )) || die "$next does not fit the versionCode scheme"
# Android refuses an update whose versionCode is lower, so it climbs with every release:
# beta N of X.Y.Z is ...N, the public X.Y.Z is ...99.
next_code=$((match[1] * 1000000 + match[2] * 10000 + match[3] * 100 + ${match[5]:-99}))
(( next_code > code )) || [[ $next == $current && $next_code == $code ]] || die "versionCode $next_code is not above $code"
tag="v$next"

print "Pier for Google TV: $current (versionCode $code) -> $next (versionCode $next_code), $channel"

# --- Checks ---------------------------------------------------------------------------------------------------------
if [[ $stage != prepare ]]; then
  # A tag on this very commit is left from a try that stopped halfway.
  tagged=$(git rev-parse -q --verify "refs/tags/$tag^{commit}" || true)
  [[ -z $tagged || $tagged == $(git rev-parse HEAD) ]] || die "tag $tag already exists"
  if [[ -n $(git status --porcelain -- . ":!$conf" ":!package.json") ]]; then
    if (( dry )); then print "warning: the working tree has changes; a real release refuses (ALLOW_DIRTY=1 overrides)"
    elif [[ ${ALLOW_DIRTY:-} != 1 ]]; then die "the working tree has uncommitted changes; commit them first (or ALLOW_DIRTY=1)"; fi
  fi
  # The branch is pushed last, so find out now whether GitHub will take it.
  theirs=$(git ls-remote $remote "refs/heads/$branch" | cut -f1)
  [[ -n $theirs ]] || die "no branch $branch on $remote"
  git merge-base --is-ancestor "$theirs" HEAD 2>/dev/null || die "$remote/$branch has commits this folder doesn't: fetch and merge first"
fi
[[ -f $keys/release.jks && -f $keys/password.txt ]] || die "the release key is not in $keys"

# --- Notes ----------------------------------------------------------------------------------------------------------
notes=$(mktemp -t pier-notes)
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
[[ -f build-tools-local/env.sh ]] && . build-tools-local/env.sh
: ${ANDROID_HOME:=$HOME/Library/Android/sdk}
# Gradle doesn't run on every Java.
[[ -n ${JAVA_HOME:-} || ! -x /usr/libexec/java_home ]] || JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME ${JAVA_HOME:+JAVA_HOME}
if [[ $stage != publish ]]; then
  run bump
  run env HARBOR_KEYSTORE="$keys/release.jks" HARBOR_KEYSTORE_PASSWORD_FILE="$keys/password.txt" android-tv/build-apk.sh
  for i in 1 2; do run cp "$apks[i]" "$old_names[i]"; done
fi

# Both files must exist, be newer than the version change, be this version of Pier and be signed with the release key,
# and the copies under the 1.3.2 names must be the same files.
check_apks() {
  local tools=$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)
  local want=$("$tools/apksigner" verify --print-certs "${apks[1]}" | sed -n 's/.*SHA-256 digest: //p' | head -1)
  local apk badging cert i
  for apk in $apks; do
    [[ -f $apk && $apk -nt $conf ]] || die "$apk was not built for this version: run --prepare"
    # Read it whole first: grep -q stopping early counts as a failure under pipefail.
    badging=$("$tools/aapt2" dump badging "$apk")
    [[ $badging == *"versionName='$next'"* ]] || die "$apk is not version $next"
    [[ $badging == *"package: name='app.harbor' versionCode='$next_code'"* ]] || die "$apk is another app or versionCode"
    [[ $badging == *"application-label:'Pier'"* ]] || die "$apk is not called Pier"
    [[ $("$tools/apksigner" verify --print-certs "$apk" | sed -n 's/.*SHA-256 digest: //p' | head -1) == "$want" ]] ||
      die "$apk is signed with a different key"
  done
  cert=$("${JAVA_HOME:+$JAVA_HOME/bin/}keytool" -list -keystore "$keys/release.jks" -storepass:file "$keys/password.txt" -v 2>/dev/null | tr -d ':' | tr 'A-F' 'a-f')
  [[ $cert == *"$want"* ]] || die "the APKs are not signed with $keys/release.jks"
  for i in 1 2; do cmp -s "$apks[i]" "$old_names[i]" || die "$old_names[i] is not a copy of $apks[i]"; done
}
run check_apks
if [[ $stage == prepare ]]; then
  (( dry )) && print "Dry run: nothing was changed." ||
    print "Ready in $out. Publish with: HARBOR_RELEASE_OK=1 scripts/release.sh $channel $next --prepared --notes-file FILE"
  exit 0
fi

# --- Commit, tag, release, push --------------------------------------------------------------------------------------
if (( dry )) || ! git diff --quiet HEAD -- $conf package.json; then
  [[ -z $tagged ]] || die "tag $tag already exists, but the version is not committed"
  run git commit -m "Release $tag" -- $conf package.json
fi
[[ -n $tagged ]] || run git tag -a "$tag" -m "Pier for Google TV $next"
run git push $remote "refs/tags/$tag"
if [[ $channel == beta ]]; then flags=(--prerelease --latest=false); else flags=(--latest); fi
title="Pier for Google TV $next"
[[ $channel == beta ]] && title="$title (beta)"
run gh release create "$tag" $apks $old_names --repo "$repo" --verify-tag --title "$title" --notes-file "$notes" $flags
run git push $remote "HEAD:refs/heads/$branch"
(( dry )) && print "Dry run: nothing was changed." || print "Released $tag: https://github.com/$repo/releases/tag/$tag"
