import assert from "node:assert/strict";
import { test } from "node:test";
import { filterPluginList, listLanguages } from "../src/lib/plugins/list-filter.ts";

const LIST = [
  { id: "ln-royal", name: "Royal Road", lang: "en" },
  { id: "ln-branco", name: "Novel Branco", lang: ["pt-BR"] },
  { id: "ad-dex", name: "MangaDex", lang: "multi" },
  { id: "ad-both", name: "Two Tongues", lang: ["en", "fr"] },
];
const ids = (query: string, language: string) =>
  filterPluginList(LIST, query, language).map((p) => p.id);

test("regions of one language are one choice, and 'every language' is not a choice", () => {
  assert.deepEqual(listLanguages(LIST), ["en", "pt", "fr"]);
});

test("a language keeps the plugins that cover it or every language", () => {
  assert.deepEqual(ids("", "pt"), ["ln-branco", "ad-dex"]);
  assert.deepEqual(ids("", "en"), ["ln-royal", "ad-dex", "ad-both"]);
  assert.equal(ids("", "").length, LIST.length);
});

test("every word typed has to match, in any order and case", () => {
  assert.deepEqual(ids("road ROYAL", ""), ["ln-royal"]);
  assert.deepEqual(ids("royal", "fr"), []);
});
