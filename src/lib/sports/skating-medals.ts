import { calendarEvents, countryName, type CalendarEvent } from "./calendar-sports";

// Figure skating medalists from Wikipedia's page for the season (CC BY-SA), whose editors fill them in
// from the ISU's result sheets. Speed skating and short track have no such list.

export type SkatingPlace = {
  name: string;
  /** IOC code as Wikipedia writes it; "AIN" for neutral athletes. */
  nation: string;
};
export type SkatingPodium = { category: string; places: SkatingPlace[] };

const PAGE = "2026–27_figure_skating_season";
export const SKATING_PAGE_URL = `https://en.wikipedia.org/wiki/${encodeURIComponent(PAGE)}`;
const API_URL =
  "https://en.wikipedia.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&origin=*" +
  `&page=${encodeURIComponent(PAGE)}`;
const CATEGORIES = [
  ["Men", "Men"],
  ["Women", "Women"],
  ["Pairs", "Pairs"],
  ["Ice dance", "Ice dance"],
] as const;

/** Podiums by the id of the calendar event they belong to. */
export function parseSkatingMedals(
  wikitext: string,
  events: CalendarEvent[] = calendarEvents("figure"),
): Map<string, SkatingPodium[]> {
  const podiums = new Map<string, SkatingPodium[]>();
  const start = wikitext.search(/^==\s*International medalists/m);
  if (start < 0) return podiums;
  const rest = wikitext.slice(start + 3);
  const end = rest.search(/^==[^=]/m);
  const section = end < 0 ? rest : rest.slice(0, end);
  for (const block of section.split(/^(?====[^=])/m).slice(1)) {
    const heading = block.slice(3).trimStart().toLowerCase();
    const category = CATEGORIES.find(([prefix]) => heading.startsWith(prefix.toLowerCase()))?.[1];
    if (!category) continue;
    for (const row of block.split("\n|-")) {
      const label = /\[\[([^\]]+)\]\]/.exec(row)?.[1].split("|").at(-1);
      const event = label && matchEvent(label, events);
      if (!event) continue;
      const places = medalists(row);
      if (places.length < 3) continue;
      const list = podiums.get(event.id) ?? [];
      list.push({ category, places: places.slice(0, 3) });
      podiums.set(event.id, list);
    }
  }
  return podiums;
}

/** Medal cells read {{FS skater|USA|Name}}, or {{#invoke:flag|icon|JPN}} [[Name]]; couples have two names. */
function medalists(row: string): SkatingPlace[] {
  return row.split("\n").flatMap((line) => {
    const cell = line.trim();
    if (!/^\|(?![-}+])/.test(cell)) return [];
    const skater = /\{\{FS skater\|([^}]+)\}\}/.exec(cell);
    if (skater) {
      const [nation, ...names] = skater[1].split("|").map((part) => part.trim());
      const people = names.filter((name) => name && !name.includes("="));
      return people.length ? [{ name: people.join(" & "), nation }] : [];
    }
    const flag = /\{\{#invoke:flag\|icon\|([^}|]+)[^}]*\}\}(.*)/.exec(cell);
    const names = [...(flag?.[2] ?? "").matchAll(/\[\[([^\]]+)\]\]/g)].map((link) =>
      link[1].split("|").at(-1)!.trim(),
    );
    return flag && names.length ? [{ name: names.join(" & "), nation: flag[1].trim() }] : [];
  });
}

const words = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word && !["isu", "figure", "skating"].includes(word)),
  );
const within = (a: Set<string>, b: Set<string>) => [...a].every((word) => b.has(word));

/** "Skate Canada International" is the calendar's "Skate Canada"; "JGP China" is the junior event held there. */
function matchEvent(label: string, events: CalendarEvent[]): CalendarEvent | undefined {
  if (/^JGP (?!Final)/.test(label)) {
    const place = label.slice(4).toLowerCase();
    return events.find((event) => {
      if (event.name !== "Junior Grand Prix") return false;
      const country = event.country === "TR" ? "turkey" : countryName(event.country).toLowerCase();
      return country.startsWith(place) || place.startsWith(country);
    });
  }
  if (label === "JGP Final" || label.includes("Junior Grand Prix Final"))
    return events.find((event) => event.name === "Junior Grand Prix Final");
  const want = words(label);
  return events.find((event) => {
    if (event.name === "Junior Grand Prix" || event.junior !== want.has("junior")) return false;
    const have = words(event.name);
    return within(have, want) || within(want, have);
  });
}

const FRESH_MS = 30 * 60_000;
let saved: { at: number; podiums: Map<string, SkatingPodium[]> } | null = null;

export async function fetchSkatingMedals(
  signal: AbortSignal,
): Promise<Map<string, SkatingPodium[]>> {
  if (saved && Date.now() - saved.at < FRESH_MS) return saved.podiums;
  const { sportsJson } = await import("./hub-data");
  const data = (await sportsJson(API_URL, signal)) as { parse?: { wikitext?: string } };
  const podiums = parseSkatingMedals(data.parse?.wikitext ?? "");
  saved = { at: Date.now(), podiums };
  return podiums;
}
