import assert from "node:assert/strict";
import test from "node:test";
import type { MangaListing } from "../src/lib/manga/directory.ts";

const stored = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
    key: (i: number) => [...stored.keys()][i] ?? null,
    get length() {
      return stored.size;
    },
  },
  document: { addEventListener: () => {}, documentElement: {}, visibilityState: "visible" },
});

const { catalogueListing, isCatalogueId, listingId, listingSummary } =
  await import("../src/lib/manga/catalogue-title.ts");
const { linkListing, linkedIds } = await import("../src/lib/manga/reading-links.ts");

const listing: MangaListing = {
  key: "a:105778",
  id: 105778,
  title: "Chainsaw Man",
  altTitles: ["チェンソーマン"],
  synopsis: "Denji has a chainsaw dog.",
  genres: ["Action"],
  status: "RELEASING",
};

test("a catalogue title opens under its own id and shows at once", async () => {
  const id = listingId(listing);
  assert.equal(isCatalogueId(id), true);
  assert.deepEqual(await catalogueListing(id), listing);
  const summary = listingSummary(listing);
  assert.equal(summary.id, id);
  assert.equal(summary.status, "ongoing");
  assert.equal(summary.altTitle, "チェンソーマン");
});

test("a title only a source knows opens under the source's id", () => {
  const id = listingId({ ...listing, key: "s:mangadex::abc", id: 0 });
  assert.equal(id, "mangadex::abc");
  assert.equal(isCatalogueId(id), false);
});

test("the copies sources have of a series are found by its catalogue key, newest first", () => {
  linkListing("one::1", listing);
  linkListing("other::9", { ...listing, key: "a:1" });
  linkListing("two::2", listing);
  assert.deepEqual(linkedIds(listing.key), ["two::2", "one::1"]);
});
