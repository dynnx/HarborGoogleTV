import assert from "node:assert/strict";
import test from "node:test";
import { tvGuideStillGood } from "@/lib/iptv/epg-store";
import type { EpgChannelMeta, EpgIndex, EpgProgram } from "@/lib/iptv/types";
import { drainBlocks, parseXmltv } from "@/lib/iptv/xmltv";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 15, 18);

const stamp = (ms: number) =>
  `${new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14)} +0000`;
const programme = (channel: string, from: number, to: number, title: string) =>
  `<programme start="${stamp(from)}" stop="${stamp(to)}" channel="${channel}"><title>${title}</title><desc>About ${title}</desc></programme>`;

const guide = [
  "<tv>",
  '<channel id="a"><display-name>A &amp; B</display-name><icon src="a.png"/></channel>',
  programme("a", NOW - 9 * HOUR, NOW - 8 * HOUR, "Over"),
  programme("a", NOW - HOUR, NOW + HOUR, "Now"),
  '<channel id="late"><display-name>Late</display-name></channel>',
  programme("late", NOW + HOUR, NOW + 2 * HOUR, "Next"),
  programme("a", NOW + 40 * HOUR, NOW + 41 * HOUR, "Far"),
  "</tv>",
].join("\n");

test("a guide reads the same whole or cut at any point", () => {
  const whole = parseXmltv(guide);
  assert.deepEqual(
    whole.programs.map((p) => p.title),
    ["Over", "Now", "Next", "Far"],
  );
  assert.equal(whole.channelMeta.get("a")?.displayName, "A & B");
  assert.equal(whole.channelMeta.get("late")?.displayName, "Late");
  for (const size of [1, 7, 64, 200]) {
    const programs: EpgProgram[] = [];
    const meta = new Map<string, EpgChannelMeta>();
    let rest = "";
    for (let i = 0; i < guide.length; i += size)
      rest = drainBlocks(rest + guide.slice(i, i + size), programs, meta);
    assert.deepEqual(programs, whole.programs, `pieces of ${size}`);
    assert.deepEqual([...meta], [...whole.channelMeta], `pieces of ${size}`);
  }
});

test("programmes outside the kept hours are left out", () => {
  const { programs } = parseXmltv(guide, { fromMs: NOW - 6 * HOUR, toMs: NOW + 27 * HOUR });
  assert.deepEqual(
    programs.map((p) => p.title),
    ["Now", "Next"],
  );
});

test("a saved guide is used again while it still reaches ahead", () => {
  const index = (endMs: number): EpgIndex => ({
    byChannel: new Map([["a", [{ endMs } as EpgProgram]]]),
    fetchedAt: NOW,
  });
  assert.equal(tvGuideStillGood(index(NOW + 8 * HOUR), NOW - HOUR, NOW), true);
  assert.equal(tvGuideStillGood(index(NOW + HOUR), NOW - HOUR, NOW), false, "about to run out");
  assert.equal(tvGuideStillGood(index(NOW + 8 * HOUR), NOW - 7 * HOUR, NOW), false, "too old");
  assert.equal(tvGuideStillGood(index(NOW + 8 * HOUR), NOW + HOUR, NOW), false, "clock moved");
  const empty: EpgIndex = { byChannel: new Map(), fetchedAt: NOW };
  assert.equal(tvGuideStillGood(empty, NOW - HOUR, NOW), true, "an empty guide is not asked again");
});
