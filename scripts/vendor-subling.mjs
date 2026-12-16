// Brings Subling (https://github.com/dynnx/Subling, MIT) into public/subling, where Harbor serves it.
//
//   node scripts/vendor-subling.mjs ~/Developer/Subling          build its Mac web code and copy it
//   node scripts/vendor-subling.mjs ~/Developer/Subling --built  copy what is in dist/mac/Web already
//
// Subling's own files stay as they are. Only these change: the two bridge lookups read
// window.__slHandlers (set by host/prelude.js), addresses point at Harbor, and each page loads the
// prelude and Subling's shim first, as its own apps do.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/subling");
const [checkout, flag] = process.argv.slice(2);
if (!checkout) {
  console.error("Usage: node scripts/vendor-subling.mjs <Subling checkout> [--built]");
  process.exit(1);
}
const source = resolve(checkout);
if (flag !== "--built") {
  execFileSync("node", ["scripts/build.mjs", "mac"], { cwd: source, stdio: "inherit" });
}
const web = join(source, "dist/mac/Web");
if (!existsSync(join(web, "mac/app.json"))) throw new Error(`No Mac build in ${web}`);

// Harbor's own files sit in host/ and survive an update.
for (const name of [
  "bg",
  "cards",
  "content",
  "home",
  "icons",
  "ios",
  "library",
  "mac",
  "options",
  "reader",
  "shared",
  "study",
  "ui",
]) {
  rmSync(join(out, name), { recursive: true, force: true });
  cpSync(join(web, name), join(out, name), { recursive: true });
}
cpSync(join(source, "LICENSE"), join(out, "LICENSE"));
// The iPhone's Shorts feed player and microphone listener have no use here.
for (const name of [
  "ios/ios-ears.js",
  "ios/ios-content.js",
  "ios/ios-page.js",
  "ios/feed/player.js",
  "ios/feed/frame.js",
]) {
  rmSync(join(out, name), { force: true });
}

function patch(file, pairs) {
  const path = join(out, file);
  let text = readFileSync(path, "utf8");
  for (const [from, to] of pairs) {
    if (text.split(from).length !== 2) throw new Error(`${file}: expected once: ${from}`);
    text = text.replace(from, () => to);
  }
  writeFileSync(path, text);
}

patch("ios/shim.js", [
  [
    "const H = G.webkit && G.webkit.messageHandlers && G.webkit.messageHandlers.sl;",
    "const H = G.__slHandlers && G.__slHandlers.sl;",
  ],
  [
    "return 'subling://app/' + String(path || '').replace(/^\\/+/, '');",
    "return new URL('/subling/' + String(path || '').replace(/^\\/+/, ''), location.href).href;",
  ],
  [
    "if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return nativeFetch(input, init);",
    "if ((abs.protocol !== 'http:' && abs.protocol !== 'https:') || abs.host === location.host) return nativeFetch(input, init);",
  ],
]);
patch("mac/mpv-glue.js", [
  [
    "const H = g.webkit && g.webkit.messageHandlers && g.webkit.messageHandlers.mpv;",
    "const H = g.__slHandlers && g.__slHandlers.mpv;",
  ],
]);

const app = JSON.parse(readFileSync(join(out, "mac/app.json"), "utf8"));
const { manifest } = JSON.parse(readFileSync(join(out, "ios/app.json"), "utf8"));
writeFileSync(
  join(out, "host/manifest.js"),
  `globalThis.__slManifest = ${JSON.stringify(manifest)};\n`,
);

const first = (kind) =>
  `<script src="../host/manifest.js"></script>\n<script src="../host/prelude.js" data-kind="${kind}"></script>\n<script src="../ios/shim.js"></script>\n`;

const pages = [
  "home/home.html",
  "cards/cards.html",
  "library/library.html",
  "reader/reader.html",
  "options/options.html",
  "study/study.html",
];
for (const [file, kind] of [["ios/engine.html", "engine"], ...pages.map((p) => [p, "page"])]) {
  const path = join(out, file);
  const text = readFileSync(path, "utf8");
  const at = text.indexOf("<script src=");
  if (at < 0) throw new Error(`${file}: no scripts`);
  writeFileSync(path, text.slice(0, at) + first(kind) + text.slice(at));
}

const overlay = join(out, "mac/overlay.html");
const html = readFileSync(overlay, "utf8");
const scripts = [
  ...app.content.filter((p) => p !== "content/main.js"),
  "host/overlay.js",
  "content/main.js",
]
  .map((p) => `<script src="../${p}"></script>`)
  .join("\n");
if (!html.includes("</body>")) throw new Error("overlay.html: no body end");
writeFileSync(overlay, html.replace("</body>", `${first("content")}${scripts}\n</body>`));
console.log(`Subling ${app.version} is in public/subling`);
