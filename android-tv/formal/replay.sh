#!/bin/sh
# Runs ReadAheadReplay.kt on ReadAhead.kt, on this computer. Takes the Kotlin
# compiler that Gradle already downloaded for the Android build.
#   android-tv/formal/replay.sh [another ReadAhead.kt]
set -e
cd "$(dirname "$0")"
code=${1:-../java/ReadAhead.kt}
v=2.2.20
jars=${GRADLE_USER_HOME:-$HOME/.gradle}/caches/modules-2/files-2.1
one() { find "$jars" -name "$1" | head -1; }
need=""
for j in "kotlin-compiler-embeddable-$v.jar" "kotlin-stdlib-$v.jar" "kotlin-script-runtime-$v.jar" \
  "kotlin-daemon-embeddable-$v.jar" "kotlin-reflect-1.6.10.jar" "kotlinx-coroutines-core-jvm-1.8.0.jar" "annotations-13.0.jar"; do
  found=$(one "$j"); [ -n "$found" ] || { echo "missing $j: build the Android app once" >&2; exit 2; }
  need="$need:$found"
done
java=${JAVA_HOME:+$JAVA_HOME/bin/}java
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
"$java" -cp "${need#:}" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -nowarn \
  -cp "$(one "kotlin-stdlib-$v.jar")" -d "$out" "$code" ReadAheadReplay.kt
"$java" -cp "$out:$(one "kotlin-stdlib-$v.jar")" ReadAheadReplayKt
