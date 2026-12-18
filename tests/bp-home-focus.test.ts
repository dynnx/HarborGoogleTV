import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", { url: "https://tv.invalid" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  localStorage: dom.window.localStorage,
  sessionStorage: dom.window.sessionStorage,
});
const { bpRailStep, setBpRailRoute } = await import("../src/views/big-picture/bp-focus-core");

// Each card is written as id:left:width, the way the rows lie on a 1280 wide screen.
const cells = (list: string) =>
  list
    .split(" ")
    .map((c) => c.split(":"))
    .map(
      ([id, left, width]) =>
        `<button data-bp-focusable data-bp-restore-key="${id}" data-box="${left},${width}">${id}</button>`,
    )
    .join("");
const track = (list: string) => `<div data-bp-scroll-x>${cells(list)}</div>`;
const rail = (index: number, key: string, inner: string) =>
  `<div data-bp-rail-row="${index}"><section data-bp-row data-bp-row-key="${key}">${inner}</section></div>`;
const TABS = `<div data-bp-row data-bp-row-key="services-tabs"><div data-bp-scroll-x data-bp-head-tabs>
  <button data-bp-focusable aria-selected="false" data-bp-restore-key="bp-lead:tab:netflix" data-box="180,80">netflix</button>
  <button data-bp-focusable aria-selected="true" data-bp-restore-key="bp-lead:tab:max" data-box="270,80">max</button>
</div></div>`;

function screen(streaming: string, studio = true) {
  document.body.innerHTML = `<div data-bp-root ${studio ? "data-bp-studio" : ""}><div data-bp-scroll-y>
    ${rail(0, "cw", track("cw0:48:270 cw1:332:270 cw2:616:270 cw3:900:270"))}
    ${rail(1, "services", TABS + streaming)}
    ${rail(2, "popular", track("p0:48:150 p1:212:150 p2:376:150 p3:540:150 p4:704:150 p5:868:150"))}
  </div></div>`;
  for (const el of document.querySelectorAll<HTMLElement>("[data-box]")) {
    const [left, width] = (el.dataset.box ?? "").split(",").map(Number);
    const box = { left, width, right: left + width, top: 100, height: 100, bottom: 200 };
    el.getBoundingClientRect = () => ({ ...box, x: left, y: 100 }) as DOMRect;
  }
  setBpRailRoute("home");
}

function go(from: string, dir: "up" | "down"): string | null {
  const at = [...document.querySelectorAll<HTMLElement>("button")].find(
    (b) => b.textContent === from,
  );
  assert.ok(at, from);
  return bpRailStep(at, dir)?.el.textContent ?? null;
}

test("Up and Down land on the card nearest to the one the remote is on", () => {
  screen(track("s0:48:270 s1:332:270 s2:616:270 s3:900:270"));
  assert.equal(go("cw2", "down"), "s2");
  assert.equal(go("s2", "down"), "p4");
  assert.equal(go("p2", "up"), "s1");
  assert.equal(go("p5", "up"), "s3");
});

test("in Streaming Up goes from a card to the chosen service, and Down comes back", () => {
  screen(track("s0:48:270 s1:332:270 s2:616:270"));
  assert.equal(go("s2", "up"), "max");
  assert.equal(go("max", "down"), "s0");
  assert.equal(go("max", "up"), "cw0");
});

test("the tabs hold the remote while their cards are on the way, and let go when there are none", () => {
  screen(`<div data-bp-head-wait="true"></div>`);
  assert.equal(go("cw0", "down"), "max");
  assert.equal(go("max", "down"), "max");
  screen("");
  assert.equal(go("max", "down"), "p1");
});

test("Harbor classic keeps landing on the first card", () => {
  screen(track("s0:48:270 s1:332:270"), false);
  assert.equal(go("cw3", "down"), "s0");
});
