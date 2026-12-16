import type { HomeRow } from "@/views/home/home-types";
import type { SourceRow } from "./custom-sources";

export type HomeRowCustomization = {
  order: string[];
  hidden: string[];
  renamed: Record<string, string>;
  numerals: string[];
  heroSource: string | null;
  customSources: SourceRow[];
  listRows?: string[];
  playButtonSquare?: boolean;
  secondaryMoreInfo?: boolean;
  cwTop?: boolean;
  addonNames?: boolean;
  shown?: string[];
};

/** Rows that wait in "Customize home" until they are switched on there. */
export const HOME_ROWS_OFF_AT_FIRST: ReadonlySet<string> = new Set([
  "tmdb-airing-today",
  "tmdb-anime-crunchyroll",
  "tmdb-anime-netflix",
  "tmdb-anime-manga",
  "tmdb-anime-long",
]);

export function applyHomeRowCustomization(
  rows: HomeRow[],
  custom: HomeRowCustomization,
  includeHidden = false,
): HomeRow[] {
  const renamed = rows
    .filter((r) => includeHidden || !isRowHidden(custom, r.key))
    .map((r) => ({
      ...r,
      name: custom.renamed[r.key] ?? r.name,
    }));
  if (custom.order.length === 0) return renamed;
  const byKey = new Map(renamed.map((r) => [r.key, r]));
  const ordered: HomeRow[] = [];
  for (const k of custom.order) {
    const r = byKey.get(k);
    if (r) ordered.push(r);
  }
  const orderedKeys = new Set(custom.order);
  for (const r of renamed) {
    if (!orderedKeys.has(r.key)) ordered.push(r);
  }
  return ordered;
}

/** Rows on Home for a while lead a saved order that does not name them, for display only. */
export function leadWithUnplacedRows(
  custom: HomeRowCustomization,
  rows: HomeRow[],
): HomeRowCustomization {
  if (custom.order.length === 0) return custom;
  const unplaced = rows.map((row) => row.key).filter((key) => !custom.order.includes(key));
  return unplaced.length > 0 ? { ...custom, order: [...unplaced, ...custom.order] } : custom;
}

export function isRowHidden(
  custom: Pick<HomeRowCustomization, "hidden" | "shown">,
  key: string,
): boolean {
  if (custom.hidden?.includes(key)) return true;
  return HOME_ROWS_OFF_AT_FIRST.has(key) && !custom.shown?.includes(key);
}

export function effectiveOrder(rows: HomeRow[], custom: HomeRowCustomization): string[] {
  const live = rows.map((r) => r.key);
  const liveSet = new Set(live);
  const out: string[] = [];
  for (const k of custom.order) {
    if (liveSet.has(k)) out.push(k);
  }
  const seen = new Set(out);
  for (const k of live) {
    if (!seen.has(k)) out.push(k);
  }
  return out;
}

export function moveRow(
  custom: HomeRowCustomization,
  rows: HomeRow[],
  key: string,
  delta: -1 | 1,
): HomeRowCustomization {
  const order = effectiveOrder(rows, custom);
  const idx = order.indexOf(key);
  if (idx < 0) return custom;
  const target = idx + delta;
  if (target < 0 || target >= order.length) return custom;
  const next = order.slice();
  [next[idx], next[target]] = [next[target], next[idx]];
  return { ...custom, order: next };
}

/** Moves a row as Home shows it; a leading row is saved only once a move reaches it. */
export function moveShownRow(
  saved: HomeRowCustomization,
  leadRows: HomeRow[],
  rows: HomeRow[],
  key: string,
  delta: -1 | 1,
): HomeRowCustomization {
  const shown = leadWithUnplacedRows(saved, leadRows);
  const moved = moveRow(shown, rows, key, delta);
  if (moved === shown) return saved;
  const neighbour = moved.order[moved.order.indexOf(key) - delta];
  const leading = shown.order.filter(
    (k) => !saved.order.includes(k) && k !== key && k !== neighbour,
  );
  return { ...saved, order: moved.order.filter((k) => !leading.includes(k)) };
}

export function toggleRowHidden(custom: HomeRowCustomization, key: string): HomeRowCustomization {
  const hidden = custom.hidden.filter((k) => k !== key);
  if (!HOME_ROWS_OFF_AT_FIRST.has(key)) {
    return { ...custom, hidden: custom.hidden.includes(key) ? hidden : [...hidden, key] };
  }
  const shown = (custom.shown ?? []).filter((k) => k !== key);
  return { ...custom, hidden, shown: isRowHidden(custom, key) ? [...shown, key] : shown };
}

export function renameRow(
  custom: HomeRowCustomization,
  key: string,
  label: string,
): HomeRowCustomization {
  const trimmed = label.trim();
  const renamed = { ...custom.renamed };
  if (!trimmed) {
    delete renamed[key];
  } else {
    renamed[key] = trimmed;
  }
  return { ...custom, renamed };
}

export function toggleRowNumerals(custom: HomeRowCustomization, key: string): HomeRowCustomization {
  const cur = custom.numerals ?? [];
  const has = cur.includes(key);
  return { ...custom, numerals: has ? cur.filter((k) => k !== key) : [...cur, key] };
}

export function toggleHeroSource(custom: HomeRowCustomization, key: string): HomeRowCustomization {
  return { ...custom, heroSource: custom.heroSource === key ? null : key };
}

export function togglePlayButtonSquare(custom: HomeRowCustomization): HomeRowCustomization {
  return { ...custom, playButtonSquare: !custom.playButtonSquare };
}

export function toggleSecondaryMoreInfo(custom: HomeRowCustomization): HomeRowCustomization {
  return { ...custom, secondaryMoreInfo: !custom.secondaryMoreInfo };
}

export function toggleCwTop(custom: HomeRowCustomization): HomeRowCustomization {
  return { ...custom, cwTop: !custom.cwTop };
}

export function toggleAddonNames(custom: HomeRowCustomization): HomeRowCustomization {
  return { ...custom, addonNames: !custom.addonNames };
}

/** Whether a row is drawn with big numbers: a Top 10 starts that way, any other is switched to it. */
export function isRowRanked(
  custom: Pick<HomeRowCustomization, "numerals">,
  row: Pick<HomeRow, "key" | "rank">,
): boolean {
  return (custom.numerals ?? []).includes(row.key) !== !!row.rank;
}

/** The addon name to show beside a row's title, or null when there is nothing to add. */
export function homeRowAddonLabel(
  row: Pick<HomeRow, "addonName">,
  title: string,
  show: boolean,
): string | null {
  const name = row.addonName?.trim();
  if (!show || !name) return null;
  // "Trakt Trending" from the addon "Trakt" already says where it comes from.
  return title.toLowerCase().includes(name.toLowerCase()) ? null : name;
}

export function addListRow(custom: HomeRowCustomization, listId: string): HomeRowCustomization {
  const cur = custom.listRows ?? [];
  if (cur.includes(listId)) return custom;
  return { ...custom, listRows: [...cur, listId] };
}

export function removeListRow(custom: HomeRowCustomization, listId: string): HomeRowCustomization {
  const cur = custom.listRows ?? [];
  return { ...custom, listRows: cur.filter((id) => id !== listId) };
}

export function resetHomeRows(): HomeRowCustomization {
  return {
    order: [],
    hidden: [],
    renamed: {},
    numerals: [],
    heroSource: null,
    customSources: [],
    listRows: [],
    playButtonSquare: false,
    secondaryMoreInfo: false,
    cwTop: false,
    addonNames: false,
    shown: [],
  };
}
