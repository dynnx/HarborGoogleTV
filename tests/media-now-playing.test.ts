import assert from "node:assert/strict";
import test from "node:test";
import { nowPlayingOf } from "../src/lib/player/now-playing";
import type { PlayerSrc } from "../src/lib/view";

const meta = { id: "x", type: "series", name: "Show", poster: "p", background: "b" };

test("a series shows its episode, a film its name", () => {
  const episode = { season: 2, episode: 3, name: "Home", still: "s" };
  assert.deepEqual(nowPlayingOf({ meta, episode } as unknown as PlayerSrc, false), {
    title: "Show",
    subtitle: "S2 E3 · Home",
    artUrl: "s",
  });
  assert.deepEqual(nowPlayingOf({ meta } as unknown as PlayerSrc, false), {
    title: "Show",
    subtitle: "",
    artUrl: "b",
  });
});

test("live TV shows the programme with its channel, or the channel alone", () => {
  const channel = { ...meta, name: "News 1", background: undefined };
  const at = (liveProgram?: string) =>
    nowPlayingOf({ meta: channel, liveProgram } as unknown as PlayerSrc, true);
  assert.deepEqual(at("Evening news"), { title: "Evening news", subtitle: "News 1", artUrl: "p" });
  assert.deepEqual(at(), { title: "News 1", subtitle: "", artUrl: "p" });
});
