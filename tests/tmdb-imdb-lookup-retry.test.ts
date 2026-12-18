import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import ts from "typescript";
import { lruSet } from "../src/lib/cache.ts";

const ID = "tmdb:movie:550";
const IMDB_KEY = "harbor.tmdb.imdb.v1";

function load(get: () => Promise<unknown>) {
  const code = ts.transpileModule(
    readFileSync("src/lib/providers/tmdb/tmdb-imdb-resolve.ts", "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText;
  const api: Record<string, any> = {};
  const saves: Array<() => void> = [];
  const mocks: Record<string, any> = {
    react: { useEffect() {}, useState: () => [undefined, () => {}] },
    "../../cache": { lruSet },
    "./tmdb-client": { get },
  };
  new Function("require", "exports", "window", "clearTimeout", code)(
    (name: string) => mocks[name],
    api,
    { setTimeout: (fn: () => void) => saves.push(fn) },
    () => {},
  );
  return { api, save: () => saves.splice(0).forEach((fn) => fn()) };
}

test("a failed lookup is asked again instead of hiding the IMDb ID for good", async (t: any) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  localStorage.clear();
  let calls = 0;
  const { api, save } = load(async () => (++calls === 1 ? null : { imdb_id: "tt0137523" }));
  assert.equal(await api.tmdbImdbId("key", ID), null);
  assert.equal(await api.tmdbImdbId("key", ID), null);
  assert.equal(calls, 1);
  save();
  assert.equal(localStorage.getItem(IMDB_KEY), "{}");
  t.mock.timers.tick(10_000);
  assert.equal(await api.tmdbImdbId("key", ID), "tt0137523");
  save();
  assert.deepEqual(JSON.parse(localStorage.getItem(IMDB_KEY)!), { [ID]: "tt0137523" });
});

test("misses saved by earlier versions are asked again", async () => {
  localStorage.clear();
  localStorage.setItem(IMDB_KEY, JSON.stringify({ [ID]: null }));
  const { api } = load(async () => ({ imdb_id: "tt0137523" }));
  assert.equal(await api.tmdbImdbId("key", ID), "tt0137523");
});

test("a title TMDB lists without an IMDb ID is asked once per session", async () => {
  localStorage.clear();
  let calls = 0;
  const { api } = load(async () => (calls++, { imdb_id: null }));
  assert.equal(await api.tmdbImdbId("key", ID), null);
  assert.equal(await api.tmdbImdbId("key", ID), null);
  assert.equal(calls, 1);
});

test("a pair learned from another provider survives a failed lookup", async () => {
  localStorage.clear();
  let fail = () => {};
  const { api } = load(() => new Promise((resolve) => (fail = () => resolve(null))));
  const pending = api.tmdbImdbId("key", ID);
  api.rememberTmdbImdbPair(ID, "tt0137523");
  fail();
  assert.equal(await pending, "tt0137523");
});
