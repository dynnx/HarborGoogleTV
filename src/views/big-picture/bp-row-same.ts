import type { BpRowLead } from "./bp-row-header";

function sameFields(a: object, b: object): boolean {
  const had = a as Record<string, unknown>;
  const now = b as Record<string, unknown>;
  const keys = Object.keys(now);
  return Object.keys(had).length === keys.length && keys.every((key) => had[key] === now[key]);
}

/**
 * Props comparison for a memoised row. Pages write a row's `lead` as a literal, so
 * it is a new object on every render and is compared by what it says.
 */
export function sameBpRowProps<P extends { lead?: BpRowLead }>(
  a: Readonly<P>,
  b: Readonly<P>,
): boolean {
  const { lead: hadLead, ...had } = a;
  const { lead: nowLead, ...now } = b;
  if (!sameFields(had, now)) return false;
  return hadLead === nowLead || (!!hadLead && !!nowLead && sameFields(hadLead, nowLead));
}
