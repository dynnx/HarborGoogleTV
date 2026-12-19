#!/bin/sh
# Puts a new logo everywhere the app shows one.
#   brand/apply-icon.sh <mark.svg> <icon.svg>
# mark.svg: one white shape, viewBox 0 0 512 512, transparent.
# icon.svg: the full square, 1024, corners not rounded. Rounding happens here.
# Needs Google Chrome (it does the drawing) and python3 with Pillow.
set -e
[ -f "$1" ] && [ -f "$2" ] || { echo "Usage: brand/apply-icon.sh <mark.svg> <icon.svg>" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
exec python3 "$here/apply_icon.py" "$1" "$2"
