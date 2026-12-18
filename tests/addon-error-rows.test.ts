// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import { isErrorMeta, isErrorStream, isSourceStream } from "../src/lib/addon-error-card.ts";
import { fetchCatalogRow, type Addon } from "../src/lib/addons.ts";
import { clearAddonStreamCache, fetchAddonStreams } from "../src/lib/streams/addons.ts";

const errorRow = {
  name: "[❌] Flix-Streams",
  description: "404 - Not Found",
  externalUrl: "https://github.com/Viren070/AIOStreams",
  streamData: { type: "error", id: "error.[❌] Flix-Streams" },
};
const statisticRow = {
  name: "Scrape Summary",
  externalUrl: "https://github.com/Viren070/AIOStreams",
  streamData: { type: "statistic" },
};
const movieRow = { name: "1080p", url: "https://cdn.example/movie.mkv" };

const addon: Addon = {
  transportUrl: "https://aio.example/manifest.json",
  manifest: {
    id: "aio",
    name: "AIO",
    types: ["movie"],
    resources: [{ name: "stream", types: ["movie"], idPrefixes: ["tt", "tmdb:"] }],
    catalogs: [{ type: "movie", id: "top", name: "Top" }],
  },
};

async function withAnswers<T>(
  answer: (url: string) => { status?: number; body: unknown },
  run: () => Promise<T>,
): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const { status = 200, body } = answer(decodeURIComponent(String(input)));
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    clearAddonStreamCache();
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

async function ask(answer: (url: string) => { status?: number; body: unknown }) {
  let failed: string[] = [];
  const streams = await withAnswers(answer, () =>
    fetchAddonStreams(
      [addon],
      { type: "movie", ids: ["tmdb:550", "tt0137523"] },
      new AbortController().signal,
      undefined,
      (progress) => {
        failed = (progress.failures ?? []).map((f) => f.code);
      },
    ),
  );
  return { names: streams.map((s) => s.name), failed };
}

test("an error row for one identity lets the other identity answer", async () => {
  const { names, failed } = await ask((url) => ({
    body: { streams: url.includes("tmdb:") ? [movieRow] : [errorRow] },
  }));
  assert.deepEqual(names, ["1080p"]);
  assert.deepEqual(failed, []);
});

test("an HTTP error for one identity lets the other identity answer", async () => {
  const { names, failed } = await ask((url) =>
    url.includes("tmdb:")
      ? { body: { streams: [movieRow] } }
      : { status: 404, body: { error: "Not Found" } },
  );
  assert.deepEqual(names, ["1080p"]);
  assert.deepEqual(failed, []);
});

test("statistics alone do not count as a found source", async () => {
  const { names } = await ask((url) => ({
    body: { streams: url.includes("tmdb:") ? [movieRow] : [statisticRow] },
  }));
  assert.deepEqual(names, ["1080p"]);
});

test("an addon with nothing but errors is reported as failed", async () => {
  const { names, failed } = await ask(() => ({ body: { streams: [errorRow] } }));
  assert.deepEqual(names, []);
  assert.deepEqual(failed, ["http"]);
});

test("error rows are dropped from beside real sources", async () => {
  const { names, failed } = await ask(() => ({ body: { streams: [errorRow, movieRow] } }));
  assert.deepEqual(names, ["1080p"]);
  assert.deepEqual(failed, []);
});

test("an error card is not a catalog title", async () => {
  const row = await withAnswers(
    () => ({
      body: {
        metas: [
          { id: "aiostreamserror.%7B%7D", type: "movie", name: "[❌] AIO - Error" },
          { id: "tt0137523", type: "movie", name: "Fight Club" },
        ],
      },
    }),
    () => fetchCatalogRow(addon, addon.manifest.catalogs![0]),
  );
  assert.deepEqual(
    row.value?.metas.map((m) => m.name),
    ["Fight Club"],
  );
});

test("real titles and playable rows are never taken for errors", () => {
  assert.equal(
    isErrorMeta({ id: "tt1", name: "404", description: "404 - Run", releaseInfo: "2011" }),
    false,
  );
  assert.equal(isErrorMeta({ id: "tt2", name: "Error", description: "A quiet film." }), false);
  assert.equal(isErrorMeta({ id: "kitsu:1", name: "Flix", description: "404 - Not Found" }), true);
  assert.equal(isErrorStream({ name: "[❌] Not ready", url: "https://cdn.example/x" }), false);
  assert.equal(isSourceStream({ name: "Netflix", externalUrl: "https://netflix.example/1" }), true);
});
