import "./_indexeddb-stub.ts";
import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { aidokuModule, SOURCE_JSON } from "./fixtures/aidoku-module.ts";
import { NOVEL_PLUGIN } from "./fixtures/lnreader-plugin.ts";
import { SandboxWorker, useSandboxWorker } from "./fixtures/sandbox-worker.mjs";

SandboxWorker.wasm = true;
after(useSandboxWorker());

const aix = (wasm: Uint8Array, json: object = SOURCE_JSON) =>
  zipSync({ "Payload/source.json": strToU8(JSON.stringify(json)), "Payload/main.wasm": wasm });
const NOVELS = [
  {
    id: "novels",
    name: "Novels",
    site: "https://novel.test/",
    lang: "English",
    version: "1.0.0",
    url: "https://l.test/novels.js",
    iconUrl: "",
  },
  {
    id: "broken",
    name: "Broken",
    site: "https://novel.test/",
    lang: "English",
    version: "1.0.0",
    url: "https://l.test/broken.js",
    iconUrl: "",
  },
];
const COMICS = {
  name: "Comics list",
  sources: [
    {
      id: "en.comics",
      name: "Comics",
      version: 3,
      iconURL: "c.png",
      downloadURL: "c.aix",
      languages: ["en"],
    },
    {
      id: "en.old",
      name: "Old",
      version: 1,
      iconURL: "o.png",
      downloadURL: "old.aix",
      languages: ["en"],
    },
  ],
};
const FILES: Record<string, string | Uint8Array> = {
  "https://l.test/plugins.min.json": JSON.stringify(NOVELS),
  "https://l.test/novels.js": NOVEL_PLUGIN,
  "https://l.test/broken.js": "module.exports = {}",
  "https://l.test/index.min.json": JSON.stringify(COMICS),
  "https://l.test/c.aix": aix(aidokuModule()),
  "https://l.test/old.aix": aix(Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]), {
    info: { ...SOURCE_JSON.info, id: "en.old", name: "Old" },
  }),
};

const realFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const asked = String(input instanceof Request ? input.url : input);
    const found = Object.keys(FILES).find(
      (url) => asked === url || asked.includes(encodeURIComponent(url)),
    );
    return found ? new Response(FILES[found] as BodyInit) : new Response("", { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

test("a pasted list goes to the right part of Harbor", async () => {
  const { detectRepoKind } = await import("../src/lib/plugins/index.ts");
  assert.equal((await detectRepoKind("https://l.test/plugins.min.json")).kind, "ebook");
  assert.equal((await detectRepoKind("https://l.test/index.min.json")).kind, "manga");
});

test("a novel plugin is added with its settings, and an update keeps the person's choices", async () => {
  const ebook = await import("../src/lib/ebook/extensions.ts");
  const repo = await ebook.browseEBookRepo("https://l.test/plugins.min.json");
  assert.deepEqual(
    repo.plugins.map((p) => [p.id, p.lang]),
    [
      ["ln-novels", "en"],
      ["ln-broken", "en"],
    ],
  );
  await ebook.installEBookPlugin(repo.plugins[0]!, repo.url);
  const held = () => ebook.installedEBookPlugins().find((p) => p.id === "ln-novels")!;
  assert.deepEqual(
    held().fields?.map((f) => f.key),
    ["sort"],
  );
  await ebook.saveEBookPluginSettings("ln-novels", { sort: "new" });
  await ebook.setEBookPluginEnabled("ln-novels", false);
  await ebook.installEBookPlugin({ ...repo.plugins[0]!, version: "1.1.0" }, repo.url);
  assert.deepEqual(
    [held().version, held().config, held().enabled],
    ["1.1.0", { sort: "new" }, false],
  );
  await assert.rejects(ebook.installEBookPlugin(repo.plugins[1]!, repo.url));
  assert.deepEqual(
    ebook.installedEBookPlugins().map((p) => p.id),
    ["ln-novels"],
  );
});

test("an Aidoku source is added after it starts, and an old one is refused by name", async () => {
  const { fetchRepo, installPlugin } = await import("../src/lib/manga/plugins/repo.ts");
  const { installedPluginsSync } = await import("../src/lib/manga/plugins/store.ts");
  const repo = await fetchRepo("https://l.test/index.min.json");
  assert.deepEqual(
    [repo.name, repo.plugins.map((p) => p.id)],
    ["Comics list", ["ad-en.comics", "ad-en.old"]],
  );
  const added = await installPlugin(repo.plugins[0]!, repo.url);
  assert.deepEqual(
    [added.format, added.version, added.baseUrl],
    ["aidoku", "3", "https://comic.test"],
  );
  await assert.rejects(installPlugin(repo.plugins[1]!, repo.url), /^Error: Old .*older version/);
  assert.deepEqual(
    installedPluginsSync().map((p) => p.id),
    ["ad-en.comics"],
  );
});
