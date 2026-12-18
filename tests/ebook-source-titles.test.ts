import assert from "node:assert/strict";
import test from "node:test";
import { mergeEBookMetadata, type EBook } from "../src/lib/ebook/api.ts";

const book = (title: string, sourceItemId: string): EBook => ({
  id: `x:${sourceItemId}`,
  source: "source",
  providerId: "x",
  sourceItemId,
  providerName: "X",
  title,
  authors: [],
  description: "",
  genres: [],
});

test("an id in the address never replaces a title that can be read", () => {
  const titles = mergeEBookMetadata(
    [
      book("Komga Novel", "E1"),
      book("Super Gene", "novel/vKY5O529-super-gene"),
      book("Élégie 1984", "/b/77"),
      book("超级神基因", "novel/super-gene"),
    ],
    [],
  ).map((item) => item.title);
  assert.deepEqual(titles, ["Komga Novel", "Super Gene", "Élégie 1984", "super gene"]);
});
