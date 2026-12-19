"""The work behind rename.sh.

The name was put in by hand and by a script on top of the original app, so the places people see it are exactly the
lines that differ from the original. Only those lines are touched: the same word in somebody else's text (a film
title, say) stays. File names, URLs, ids, storage keys and protocol words still say "Harbor" and are never reached.
"""
import collections
import pathlib
import re
import subprocess
import sys

# The last commit before the app got its own name.
ORIGINAL = "5f6f85b5a52f5ea4c80579fd2b12383d4cbf5ca1"
ROOT = pathlib.Path(__file__).resolve().parent.parent
SELF = {"brand/rename.sh", "brand/rename_name.py"}


def git(*args, check=True):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, check=check).stdout


def whole_word(name):
    # "Pier", "Pier's" and the plural "Piers", not "/pier/", "pier.tld" or part of a longer word. It may follow a
    # written line break (\n) and the slash that opens a pattern in a test.
    before = r"(?:(?<![\w/.@#&=\\-])|(?<=\\[nt])|(?<=[ (]/))"
    return re.compile(rf"{before}{re.escape(name)}(?=s?(?!\w|[/.]\w))")


def main():
    args = [a for a in sys.argv[1:] if a != "--dry"]
    dry = "--dry" in sys.argv
    if len(args) != 2 or not all(re.fullmatch(r"[^\W\d_][\w ]*", a) for a in args) or args[0] == args[1]:
        sys.exit("usage: brand/rename.sh [--dry] <old> <new>   (letters, digits and spaces only)")
    old, new = args
    if "Harbor" in args:
        sys.exit('"Harbor" also means the original project in these texts, so it cannot be swapped by this script.')
    if subprocess.run(["git", "-C", str(ROOT), "cat-file", "-e", ORIGINAL], capture_output=True).returncode:
        sys.exit("The original commit is not in this clone (shallow?). Run: git fetch --unshallow")

    pairs = [(whole_word(old), new), (whole_word(old.upper()), new.upper()), (whole_word(old.lower()), new.lower())]
    names = git("diff", "--name-only", "-z", "--diff-filter=d", ORIGINAL).split(b"\0")
    names += git("ls-files", "-z", "--others", "--exclude-standard").split(b"\0")

    planned, clashes, total = [], [], 0
    for name in sorted({n.decode() for n in names if n} - SELF):
        path = ROOT / name
        if path.is_symlink() or not path.is_file():
            continue
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # a picture
        if not any(p.search(text) for p, _ in pairs):
            continue
        before = collections.Counter(git("show", f"{ORIGINAL}:{name}", check=False).decode("utf-8", "replace").split("\n"))
        lines, count = text.split("\n"), 0
        for i, line in enumerate(lines):
            if before[line] > 0:
                before[line] -= 1
                continue
            swapped = line
            for pattern, to in pairs:
                swapped, n = pattern.subn(to, swapped)
                count += n
            if swapped != line and whole_word(new).search(line):
                clashes.append(f"{name}:{i + 1}")
            lines[i] = swapped
        if count:
            planned.append((path, "\n".join(lines)))
            total += count

    if clashes:
        sys.exit(f'"{new}" is already in the same line as "{old}", so this could not be undone:\n' + "\n".join(clashes[:20]))
    if not dry:
        for path, text in planned:
            path.write_bytes(text.encode("utf-8"))
    print(f'{"Would change" if dry else "Changed"} {total} places in {len(planned)} files: {old} -> {new}')
    if not dry:
        print("Now run brand/apply-icon.sh <mark.svg> <icon.svg>: the name is drawn into the TV banner.")


main()
