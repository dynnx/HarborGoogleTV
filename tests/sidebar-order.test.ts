import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the menu starts in the order the owner asked for", () => {
  const source = readFileSync(new URL("../src/chrome/nav-items.tsx", import.meta.url), "utf8");
  const list = source.slice(source.indexOf("NAV_ITEMS_ALL"));
  const ids = [...list.matchAll(/\bid: "([a-z]+)"/g)].map((match) => match[1]);
  const asked = ["home", "anime", "manga", "movies", "shows", "sports", "live", "games", "subling", "calendar", "catalogs"];
  assert.deepEqual(
    ids.filter((id) => asked.includes(id)).slice(0, asked.length),
    asked,
  );
});
