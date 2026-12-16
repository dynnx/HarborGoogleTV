import { useCallback, useEffect, useRef, useState } from "react";
import { isAdultAddon, listAddons, listRising, type SAAddon } from "@/lib/providers/stremio-addons";

const PAGE = 30;

/** "top", "new" and "rising" are orders; anything else is a category's slug. */
export type BpAddonList = string;

type Held = { list: BpAddonList; addons: SAAddon[]; page: number; more: boolean; failed: boolean };

export function useBpAddonDirectory(list: BpAddonList | null) {
  const [held, setHeld] = useState<Held | null>(null);
  const [loading, setLoading] = useState(false);
  const wanted = useRef(list);
  wanted.current = list;

  const load = useCallback(async (which: BpAddonList, page: number) => {
    setLoading(true);
    let addons: SAAddon[] = [];
    let more = false;
    let failed = false;
    try {
      if (which === "rising") addons = await listRising();
      else {
        const result = await listAddons({
          page,
          limit: PAGE,
          sort_by: which === "new" ? "createdAt" : "stars",
          order: "desc",
          nsfw: "exclude",
          ...(which === "top" || which === "new" ? {} : { category: which }),
        });
        addons = result.addons;
        more = result.pagination.hasNextPage;
      }
    } catch {
      failed = true;
    }
    if (wanted.current !== which) return;
    setLoading(false);
    setHeld((before) => {
      const kept = before?.list === which && page > 1 ? before.addons : [];
      const seen = new Set(kept.map((addon) => addon.uuid));
      const fresh = addons.filter((addon) => !isAdultAddon(addon) && !seen.has(addon.uuid));
      return {
        list: which,
        addons: [...kept, ...fresh],
        page: failed ? page - 1 : page,
        more: failed ? page > 1 : more,
        failed,
      };
    });
  }, []);

  useEffect(() => {
    if (list) void load(list, 1);
  }, [list, load]);

  const current = held && held.list === list ? held : null;
  return {
    addons: current?.addons ?? [],
    more: current?.more ?? false,
    failed: current?.failed ?? false,
    loading: loading || (list != null && !current),
    next: () => {
      if (!list || loading) return;
      void load(list, (current?.page ?? 0) + 1);
    },
  };
}
