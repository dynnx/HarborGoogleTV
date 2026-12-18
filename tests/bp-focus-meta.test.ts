import assert from "node:assert/strict";
import test from "node:test";
import {
  forceBpMeta,
  publishBpMeta,
  readBpMeta,
  refreshBpMeta,
} from "../src/views/big-picture/bp-focus-meta";
import type { Meta } from "../src/lib/cinemeta";

const title = (id: string, background?: string): Meta => ({
  id,
  type: "movie",
  name: id,
  background,
});

test("a picture found after the card took the ring reaches the page", () => {
  forceBpMeta(null);
  publishBpMeta(title("one"));
  refreshBpMeta(title("one", "late.jpg"));
  assert.equal(readBpMeta()?.background, "late.jpg");
});

test("a late picture never replaces another title or a picture already shown", () => {
  forceBpMeta(null);
  publishBpMeta(title("one", "first.jpg"));
  refreshBpMeta(title("one", "second.jpg"));
  refreshBpMeta(title("two", "other.jpg"));
  assert.equal(readBpMeta()?.id, "one");
  assert.equal(readBpMeta()?.background, "first.jpg");
});
