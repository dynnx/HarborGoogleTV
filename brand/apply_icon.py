"""The work behind apply-icon.sh."""
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
NAME = "Pier"
TV_RES = ROOT / "android-tv/res"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

tmp = tempfile.TemporaryDirectory()
TMP = pathlib.Path(tmp.name)


def render(src, width, height=None):
    out = TMP / "render.png"
    subprocess.run(
        [sys.executable, str(HERE / "render.py"), str(src), str(out), str(width), str(height or width)],
        check=True,
    )
    return Image.open(out).convert("RGBA").copy()


def resize(image, size):
    return image.resize((size, size), Image.LANCZOS)


def masked(image, shape):
    """Cuts an ellipse, or a square with corners of 22%, out of a full square."""
    size = image.width
    big = Image.new("L", (size * 4, size * 4), 0)
    box = (0, 0, size * 4 - 1, size * 4 - 1)
    draw = ImageDraw.Draw(big)
    if shape == "circle":
        draw.ellipse(box, fill=255)
    else:
        draw.rounded_rectangle(box, radius=round(size * 4 * 0.22), fill=255)
    out = image.copy()
    out.putalpha(ImageChops.multiply(image.getchannel("A"), big.resize((size, size), Image.LANCZOS)))
    return out


def on_canvas(image, size):
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    at = (size - image.width) // 2
    out.alpha_composite(image, (at, at))
    return out


def write(path, text):
    path.write_text(text, encoding="utf-8")
    done.append(path)


def save(image, path):
    image.save(path, optimize=True)
    done.append(path)


def replace(path, pattern, text):
    old = path.read_text(encoding="utf-8")
    new, count = re.subn(pattern, lambda _: text, old, count=1, flags=re.S)
    if count != 1:
        raise SystemExit(f"{path}: the place of the logo was not found")
    write(path, new)


done = []
mark_file, icon_file = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])

# --- The mark: one shape that takes the colour of the text around it ---------

source = mark_file.read_text(encoding="utf-8")
source = re.sub(r"<!--.*?-->|<\?.*?\?>|<(title|desc|metadata)\b.*?</\1>", "", source, flags=re.S)
found = re.search(r"<svg\b[^>]*>(.*)</svg>", source, re.S)
if not found or 'viewBox="0 0 512 512"' not in source:
    raise SystemExit("mark.svg has to be an SVG with viewBox 0 0 512 512")
inner = found.group(1).strip()
if re.search(r"<style\b|\sstyle=", inner):
    raise SystemExit("mark.svg uses CSS styles; use plain attributes such as fill instead")
# White inside a mask means "show", so only the drawn shapes lose their white.
WHITE = r"(?:#fff|#ffffff|white)"
parts = re.split(r"(<mask\b.*?</mask>)", inner, flags=re.S)
for i in range(0, len(parts), 2):
    parts[i] = re.sub(rf'\sfill="{WHITE}"', "", parts[i], flags=re.I)
    parts[i] = re.sub(rf'\sstroke="{WHITE}"', ' stroke="currentColor"', parts[i], flags=re.I)
inner = re.sub(r">\s+<", "><", "".join(parts))

# Trimmed to the shape, because the app sizes the logo by its edges.
left, top, right, bottom = render(mark_file, 1024).getchannel("A").getbbox()
left, top, right, bottom = left / 2, top / 2, right / 2, bottom / 2
side = max(right - left, bottom - top) + 4
box = [(left + right - side) / 2, (top + bottom - side) / 2, side, side]
view_box = " ".join(f"{n:g}" for n in box)

jsx = re.sub(
    r'\s([a-z]+(?:[-:][a-z]+)+)="',
    lambda m: " " + re.sub(r"[-:]([a-z])", lambda c: c.group(1).upper(), m.group(1)) + '="',
    inner,
).replace(' class="', ' className="')
# The sail class is what a kid profile colours (src/index.css).
write(
    ROOT / "src/components/icons/harbor-mark.tsx",
    f"""// Written by brand/apply-icon.sh.
export function HarborMark({{ className }}: {{ className?: string }}) {{
  return (
    <svg viewBox="{view_box}" fill="currentColor" aria-hidden className={{className}}>
      <g className="harbor-mark-sail">
        {jsx.replace("><", ">" + chr(10) + "        <")}
      </g>
    </svg>
  );
}}
""",
)

# The two pages draw it before any script has loaded.
replace(
    ROOT / "index-tv.html",
    r'<svg class="boot-mark".*?</svg>',
    f'<svg class="boot-mark" viewBox="{view_box}" fill="currentColor">{inner}</svg>',
)
replace(
    ROOT / "index.html",
    r'(?<=<div id="harbor-boot">)\s*<svg.*?</svg>',
    f'\n      <svg viewBox="{view_box}" fill="currentColor" aria-hidden="true">{inner}</svg>',
)

white = (
    f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
    f'viewBox="{view_box}" fill="#fff" color="#fff">{inner}</svg>\n'
)
write(ROOT / "src/assets/harbor-logo-test.svg", white)
save(render(ROOT / "src/assets/harbor-logo-test.svg", 200), ROOT / "public/favicon.png")

# --- The icon ----------------------------------------------------------------

icon = render(icon_file, 1024)
if icon.getchannel("A").getextrema()[0] < 255:
    raise SystemExit("icon.svg has to fill its whole square")
rounded, circle = masked(icon, "square"), masked(icon, "circle")


# Android draws the background and the stripes as two layers, and the banner needs both
# colours, so icon.svg has to be: a two-stop gradient, one full <rect> of it, then the stripes.
drawing = icon_file.read_text(encoding="utf-8")
stops = re.findall(r'stop-color="(#[0-9A-Fa-f]{6})"', drawing)
bare, rects = re.subn(r'<rect width="1024" height="1024" fill="url\(#\w+\)"/>', "", drawing)
inks = set(re.findall(r'\sfill="(#[0-9A-Fa-f]{6})"', bare))
if len(stops) != 2 or rects != 1 or len(inks) != 1:
    raise SystemExit("icon.svg has to be a two-colour background and stripes of one colour")
TOP, BOTTOM = stops
INK = inks.pop()
(TMP / "stripes.svg").write_text(bare, encoding="utf-8")
stripes = render(TMP / "stripes.svg", 1024)
plain = Image.new("RGBA", stripes.size, (255, 255, 255, 0))
plain.putalpha(stripes.getchannel("A"))


def layer(image, size):
    """One layer of the launcher icon: a launcher shows the middle 72 of its 108 units."""
    return on_canvas(resize(image, round(size * 72 / 108)), size)


def launcher_icons(res, themed=False):
    for name, scale in DENSITIES.items():
        folder = res / f"mipmap-{name}"
        size = round(48 * scale)
        full = round(108 * scale)
        save(on_canvas(resize(rounded, round(size * 160 / 192)), size), folder / "ic_launcher.png")
        save(on_canvas(resize(circle, round(size * 176 / 192)), size), folder / "ic_launcher_round.png")
        save(layer(stripes, full), folder / "ic_launcher_foreground.png")
        if themed:
            save(layer(plain, full), folder / "ic_launcher_monochrome.png")


launcher_icons(TV_RES, themed=True)
launcher_icons(ROOT / "src-tauri/icons/android")
write(
    TV_RES / "drawable/harbor_icon_background.xml",
    f"""<?xml version="1.0" encoding="utf-8"?>
<!-- Written by brand/apply-icon.sh. -->
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <gradient android:angle="270" android:startColor="{TOP}" android:endColor="{BOTTOM}" />
</shape>
""",
)

# The wide picture Google TV shows in its row of apps.
(TMP / "banner.html").write_text(
    f"""<!doctype html><meta charset="utf-8"><style>
*{{margin:0}}
body{{width:640px;height:360px;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:30px;
background:linear-gradient({TOP},{BOTTOM});color:{INK};
font:700 108px/1 "Helvetica Neue",Arial,sans-serif;letter-spacing:-1px}}
svg{{width:150px;height:150px}}</style>
<svg viewBox="{view_box}" fill="currentColor">{inner}</svg><span>{NAME}</span>""",
    encoding="utf-8",
)
save(render(TMP / "banner.html", 640, 360).convert("RGB"), TV_RES / "drawable-xhdpi/tv_banner.png")

# The README picture, with a thin grey edge so a light icon still has a shape on a white page.
edge = masked(Image.new("RGBA", (1024, 1024), "#D0D4DA"), "square")
edge.alpha_composite(resize(rounded, 1004), (10, 10))
save(resize(edge, 512), ROOT / "docs/google-tv/icon.png")

# The desktop program in this repository, which the TV app does not use.
icons = ROOT / "src-tauri/icons"
for path in sorted(icons.glob("*.png")):
    save(resize(rounded, Image.open(path).width), path)
for path in sorted((icons / "ios").glob("*.png")):
    save(resize(icon, Image.open(path).width).convert("RGB"), path)
rounded.save(icons / "icon.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 256)])
on_canvas(resize(rounded, 824), 1024).save(icons / "icon.icns")
done += [icons / "icon.ico", icons / "icon.icns"]

for path in done:
    print(path.relative_to(ROOT))
print(f"{len(done)} files written")
