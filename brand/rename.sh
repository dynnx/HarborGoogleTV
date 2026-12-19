#!/bin/sh
# Swap the app's name everywhere people see it:
#
#   brand/rename.sh <old> <new>        for example: brand/rename.sh Pier Other
#   brand/rename.sh --dry <old> <new>  only count
#
# Then run brand/apply-icon.sh again, which draws the name into the TV banner.
exec python3 "$(dirname "$0")/rename_name.py" "$@"
