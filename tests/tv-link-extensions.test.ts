import assert from "node:assert/strict";
import test from "node:test";
import { emptyBook, look, merge, type Json } from "../src/lib/tv-link/sync";
import {
  extensionKey,
  extensionLine,
  readExtension,
  type SharedExtension,
} from "../src/lib/tv-link/extension-lines";

const NOW = 1_800_000_000_000;
const chikari: SharedExtension = {
  format: "seanime-manga",
  id: "chikari",
  url: "https://example.org/chikari/manifest.json",
};

function device(start: SharedExtension[] = []) {
  const state = { list: start as SharedExtension[] | null, placed: [] as Record<string, Json>[] };
  const line = extensionLine({
    read: () => state.list,
    place: (changes) => void state.placed.push(changes),
  });
  return { state, line, book: emptyBook() };
}

test("the same extension has the same key in every Harbor", () => {
  // CloudSelfTest.swift checks these very keys.
  assert.equal(extensionKey(chikari), "key|ext|aa19a3abb0bf3c35");
  assert.equal(extensionKey({ ...chikari, id: "Chikari" }), extensionKey(chikari));
  assert.equal(
    extensionKey({ format: "aidoku", id: "en.Site", url: "https://a.example/index.json" }),
    "key|ext|5f0572e4806867a2",
  );
  assert.equal(
    extensionKey({ format: "sora", id: "any", url: "https://a.example/m.json" }),
    extensionKey({ format: "sora", id: "other", url: "https://a.example/m.json" }),
  );
});

test("an extension added here goes to the others, and one added there comes", () => {
  const a = device([chikari]);
  const b = device();
  look(a.book, [a.line], NOW);
  look(b.book, [b.line], NOW);
  const key = extensionKey(chikari);
  assert.deepEqual(a.book.items[key].v, {
    format: "seanime-manga",
    id: "chikari",
    url: chikari.url,
  });
  merge(b.book, [b.line], a.book.items, NOW);
  assert.deepEqual(Object.keys(b.state.placed.at(-1)!), [key]);

  // Not installed yet: offered again, and never taken for one that was removed.
  look(b.book, [b.line], NOW + 10);
  assert.equal(b.state.placed.length, 2);
  assert.notEqual(b.book.items[key].v, null);

  // Installed at last, which is no change of its own.
  b.state.list = [chikari];
  look(b.book, [b.line], NOW + 20);
  assert.equal(b.book.items[key].at, a.book.items[key].at);

  b.state.list = [{ ...chikari, off: true }];
  look(b.book, [b.line], NOW + 30);
  merge(a.book, [a.line], b.book.items, NOW + 30);
  assert.equal((a.state.placed.at(-1)![key] as { off?: boolean }).off, true);

  b.state.list = [];
  look(b.book, [b.line], NOW + 40);
  merge(a.book, [a.line], b.book.items, NOW + 40);
  assert.equal(a.state.placed.at(-1)![key], null);
});

test("a list that can't be read yet removes nothing", () => {
  const a = device([chikari]);
  look(a.book, [a.line], NOW);
  a.state.list = null;
  look(a.book, [a.line], NOW + 10);
  assert.notEqual(a.book.items[extensionKey(chikari)].v, null);
});

test("what isn't an extension, or sits under another's key, is refused", () => {
  const key = extensionKey(chikari);
  const { format, id, url } = chikari;
  assert.deepEqual(readExtension(key, { format, id, url }), { ...chikari, off: false });
  for (const wrong of [
    null,
    "text",
    { format, id },
    { format, id, url: "file:///etc/hosts" },
    { format, id, url: "javascript:alert(1)" },
    { format, id: "another", url },
  ])
    assert.equal(readExtension(key, wrong as Json), null);
  const pasted = device([{ ...chikari, url: "" }]);
  assert.deepEqual(pasted.line.read(), {});
});
