/** A plugin written for these tests, in the shape the published ones are compiled to. */
export const NOVEL_PLUGIN = `
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
var fetch_1 = require("@libs/fetch");
var status_1 = require("@libs/novelStatus");
var filters_1 = require("@libs/filterInputs");
var storage_1 = require("@libs/storage");
var cheerio_1 = require("cheerio");
var dayjs_1 = require("dayjs");
class Novels {
  constructor() {
    this.id = "novels"; this.name = "Novels"; this.site = "https://novel.test/"; this.version = "1.0.0";
    this.filters = { sort: { type: filters_1.FilterTypes.Picker, label: "Sort", value: "hot", options: [] } };
    this.pluginSettings = { sort: { type: "Select", label: "Sort", value: "hot",
      options: [{ label: "Hot", value: "hot" }, { label: "New", value: "new" }] } };
  }
  async list(url) {
    const $ = cheerio_1.load(await (await fetch_1.fetchApi(url)).text());
    return $("a.n").map((i, e) => ({
      name: $(e).text(), path: $(e).attr("href"), cover: this.site + $(e).find("img").attr("src").slice(1),
    })).get();
  }
  popularNovels(page, { filters }) {
    const sort = storage_1.storage.get("sort") || filters.sort.value;
    return this.list(this.site + "list?sort=" + sort + "&p=" + page);
  }
  async searchNovels(term, page) {
    return this.list(this.site + "search?q=" + encodeURIComponent(term) + "&p=" + page);
  }
  async parseNovel(path) {
    const $ = cheerio_1.load(await fetch_1.fetchText(new URL(path, this.site).href));
    return { path, name: $("h1").text(), summary: $(".sum").html(), status: status_1.NovelStatus.Ongoing,
      totalPages: 3, chapters: [] };
  }
  async parsePage(path, page) {
    const r = await fetch_1.fetchApi(this.site + "api/chapters", { method: "POST", body: JSON.stringify({ page }) });
    return { chapters: (await r.json()).map((c) => ({ name: c.n, path: c.p, page, releaseTime: dayjs_1("2024-01-02").toISOString() })) };
  }
  async parseChapter(path) {
    const $ = cheerio_1.load(await fetch_1.fetchText(this.site + path));
    return $("#text").html();
  }
}
exports.default = new Novels();
`;
