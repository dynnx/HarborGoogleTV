import { isRowHidden, type HomeRowCustomization } from "@/lib/home-customization";
import type { StreamingService } from "@/lib/settings";

/**
 * How Studio's Home draws a catalog row: "posters" for most of them, "big" with the first
 * title as one wide picture, "episodes" as wide pictures with the newest episode under them,
 * and "days" as small posters beside the day they come out.
 */
export type BpRowMix = "posters" | "big" | "episodes" | "days";

const MIX: ReadonlyMap<string, BpRowMix> = new Map([
  ["tmdb-popular-movies", "big"],
  ["tmdb-popular-tv", "big"],
  ["cm-popular", "big"],
  ["anime-new", "episodes"],
  ["anime-upcoming", "days"],
]);

export function bpRowMix(key: string): BpRowMix {
  return MIX.get(key) ?? "posters";
}

export const CHRISTMAS_ROW = "christmas-picks";

/** Where Christmas Picks stands: under Streaming, or under the named catalog row. */
export type BpChristmasPlace = { after: string | null };

/**
 * The place of Christmas Picks on Home, or null when the layout hides it. Someone who moved
 * the row keeps it there; before that it stands right under Streaming.
 */
export function bpChristmasPlace(
  custom: HomeRowCustomization,
  catalog: readonly string[],
): BpChristmasPlace | null {
  if (isRowHidden(custom, CHRISTMAS_ROW)) return null;
  const at = custom.order.indexOf(CHRISTMAS_ROW);
  if (at < 0) return { after: null };
  const shown = new Set(catalog);
  const before = custom.order.slice(0, at).filter((key) => shown.has(key));
  return { after: before[before.length - 1] ?? null };
}

/** The tab Streaming opens on: the one used last while it is still on, else the first. */
export function bpStreamingTab(
  services: readonly StreamingService[],
  last: StreamingService | null,
): StreamingService | null {
  if (last && services.includes(last)) return last;
  return services[0] ?? null;
}
