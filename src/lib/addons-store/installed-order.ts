import { loadInstalled, reorderInstalled } from "@/lib/addon-store";
import { getUserAddonsRaw } from "@/lib/addons";
import { resolveEffectiveStremioAuthKey } from "@/lib/auth";
import { isNuvioProviderActive } from "@/lib/active-profile-id";
import {
  applyOrderToItems,
  loadDisplayOrder,
  saveCollectionOrder,
  saveDisplayOrder,
} from "./reorder";

/** Sorts by the order add-ons are asked in; ones nobody has placed yet keep their spot at the end. */
export function inInstalledOrder<T extends { transportUrl: string }>(items: T[]): T[] {
  return applyOrderToItems(items, [
    ...loadDisplayOrder(),
    ...loadInstalled().map((addon) => addon.transportUrl),
  ]);
}

/** Puts the add-ons on screen in their new order; ones not shown (adult, while hidden) keep their slot. */
export function mergeShownOrder(all: string[], shown: string[]): string[] {
  const visible = new Set(shown);
  const queue = shown.slice();
  const merged = all.map((url) => (visible.has(url) ? (queue.shift() ?? url) : url));
  return [...merged, ...queue];
}

export function saveOrderOnDevice(shown: string[]): void {
  const held = [...loadDisplayOrder(), ...loadInstalled().map((addon) => addon.transportUrl)];
  const urls = mergeShownOrder([...new Set(held)], shown);
  saveDisplayOrder(urls);
  reorderInstalled(urls);
}

/** Carries the order to the Stremio account. True when there is no account to carry it to. */
export async function saveOrderToAccount(
  authKey: string | null | undefined,
  shown: string[],
): Promise<boolean> {
  const key = isNuvioProviderActive() ? null : resolveEffectiveStremioAuthKey(authKey);
  if (!key) return true;
  const current = await getUserAddonsRaw(key);
  if (!current) return false;
  if (current.length < 2) return true;
  const held = current.map((addon) => addon.transportUrl);
  const next = applyOrderToItems(
    current,
    mergeShownOrder(
      held,
      shown.filter((url) => held.includes(url)),
    ),
  );
  if (next.every((addon, i) => addon === current[i])) return true;
  return (await saveCollectionOrder(key, current, next, false)).ok;
}
