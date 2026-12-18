import assert from "node:assert/strict";
import test from "node:test";
import { activeLayout, DEFAULT_THEME, menuPositionOf, withMenuPosition } from "../src/lib/theme.ts";
import { sanitizeTheme } from "../src/lib/settings/load.ts";

test("the default theme keeps the left sidebar", () => {
  assert.equal(activeLayout(DEFAULT_THEME), "sidebar");
  assert.equal(menuPositionOf(activeLayout(DEFAULT_THEME)), "left");
});

test("Top swaps a left menu for the top dock, Left swaps a top menu for the sidebar", () => {
  assert.equal(withMenuPosition("sidebar", "top"), "topdock");
  assert.equal(withMenuPosition("dracula", "top"), "topdock");
  assert.equal(withMenuPosition("minui", "top"), "topdock");
  assert.equal(withMenuPosition("royal", "top"), "royal");
  assert.equal(withMenuPosition("topdock", "left"), "sidebar");
  assert.equal(withMenuPosition("midnight", "left"), "sidebar");
  assert.equal(withMenuPosition("nord", "left"), "nord");
  assert.equal(withMenuPosition("topdock", undefined), "topdock");
  assert.equal(activeLayout({ ...DEFAULT_THEME, menuPosition: "top" }), "topdock");
});

test("the saved menu choice survives loading, and junk is dropped", () => {
  assert.equal(sanitizeTheme({ ...DEFAULT_THEME, menuPosition: "top" }).menuPosition, "top");
  assert.equal(
    sanitizeTheme({ ...DEFAULT_THEME, menuPosition: "side" as never }).menuPosition,
    undefined,
  );
});
