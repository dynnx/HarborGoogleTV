import assert from "node:assert/strict";
import test from "node:test";
import { addonDescriptionText } from "../src/lib/addons-store/describe.ts";
import { mergeShownOrder } from "../src/lib/addons-store/installed-order.ts";

test("a move keeps add-ons that are not on screen in their own slot", () => {
  assert.deepEqual(mergeShownOrder(["a", "hidden", "b", "c"], ["c", "a", "b"]), [
    "c",
    "hidden",
    "a",
    "b",
  ]);
});

test("an add-on the saved order has never seen goes to the end", () => {
  assert.deepEqual(mergeShownOrder(["a", "b"], ["b", "a", "new"]), ["b", "a", "new"]);
  assert.deepEqual(mergeShownOrder([], ["b", "a"]), ["b", "a"]);
});

test("a description is one plain line, or what the add-on provides", () => {
  const base = { id: "x", name: "X" };
  assert.equal(addonDescriptionText({ ...base, description: "<b>Free</b>\n films" }), "Free films");
  assert.equal(
    addonDescriptionText({ ...base, resources: ["stream", { name: "subtitles" }] }),
    "stream · subtitles",
  );
  assert.equal(addonDescriptionText({ ...base, description: "a".repeat(400) }).length, 160);
  assert.equal(addonDescriptionText(null), "");
});
