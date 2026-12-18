import assert from "node:assert/strict";
import test from "node:test";
import { compose } from "../src/lib/addon-formats/bundle.ts";
import { inSandbox, type Web } from "./addon-formats-harness.ts";

const META = JSON.stringify({ id: "m", name: "M", lang: "en", baseUrl: "https://m.test" });

// Reads its own filters by position and looks for a "more" button, as published sources do.
const SOURCE = `
class DefaultExtension extends MProvider {
  async search(query, page, filters) {
    const [sort, types] = filters;
    const type = types.state.filter((t) => t.state).map((t) => t.value).join();
    const res = await new Client().get(
      this.source.baseUrl + "/search?q=" + query + "&sort=" + sort.values[sort.state].value + "&type=" + type);
    const doc = new Document(res.body);
    const list = doc.select("a.m").map((a) => ({ name: a.text, link: a.getHref, imageUrl: a.selectFirst("img").getSrc }));
    return { list, hasNextPage: doc.selectFirst("button").text.length > 0 };
  }
  getFilterList() {
    return [
      { name: "Sort", state: 0, values: [{ name: "Best", value: "best" }, { name: "New", value: "new" }] },
      { name: "Type", state: [{ name: "Manga", value: "manga" }, { name: "Manhwa", value: "manhwa" }] },
    ];
  }
}`;

const web: Web = () => ({ body: '<a class="m" href="/one">One</a>' });

test("a search without a tag gets the source's own filters, untouched", async () => {
  const s = inSandbox(compose("mangayomi", SOURCE, META), web);
  await s.call("search", "x", 0, "1:1");
  await s.call("search", "x", 0);
  await s.call("search", "x", 0, "not a tag");
  assert.deepEqual(
    s.asked.map((a) => a.url.split("&").slice(1).join("&")),
    ["sort=best&type=manhwa", "sort=best&type=", "sort=best&type="],
  );
});

test("an element that is not on the page reads as empty", async () => {
  const s = inSandbox(compose("mangayomi", SOURCE, META), web);
  const [one] = await s.call("search", "x", 0);
  assert.equal(one.title, "One");
  assert.equal(one.cover, undefined);
});

test("a source without filters gets an empty list", async () => {
  const source = `class DefaultExtension extends MProvider {
    async search(query, page, filters) { return { list: [{ name: JSON.stringify(filters), link: "/a" }] }; }
  }`;
  const s = inSandbox(compose("mangayomi", source, META), web);
  assert.equal((await s.call("search", "x", 0))[0].title, "[]");
});
