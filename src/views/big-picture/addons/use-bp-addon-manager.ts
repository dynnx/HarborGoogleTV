import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchManifestAt,
  installFromUrl,
  isAddonEnabled,
  manifestToConfigureUrl,
  parseAddonUrl,
  setAddonEnabled,
  uninstallAddon,
} from "@/lib/addon-store";
import {
  inInstalledOrder,
  saveOrderOnDevice,
  saveOrderToAccount,
} from "@/lib/addons-store/installed-order";
import { moveItem } from "@/lib/addons-store/reorder";
import { useAddonsCatalog, type ResolvedAddon } from "@/lib/addons-store/store";
import { useAuth } from "@/lib/auth";
import { useBpT } from "../bp-i18n";

const ACCOUNT_SAVE_MS = 1500;

export type BpAddonSetupTarget = { name: string; url: string };

function announce(id: string, installed: boolean): void {
  window.dispatchEvent(new CustomEvent("harbor:addons-changed", { detail: { id, installed } }));
}

export function useBpAddonManager() {
  const t = useBpT();
  const { authKey } = useAuth();
  const { installedAddons, installedIds, loading, refetch } = useAddonsCatalog(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [setup, setSetup] = useState<BpAddonSetupTarget | null>(null);
  const [, redraw] = useState(0);
  const alive = useRef(true);
  const saveTimer = useRef<number | null>(null);
  const pending = useRef<string[] | null>(null);

  const installed = useMemo(() => {
    const sorted = inInstalledOrder(installedAddons);
    if (!order) return sorted;
    const rank = new Map(order.map((url, i) => [url, i]));
    const last = order.length;
    return [...sorted].sort(
      (a, b) => (rank.get(a.transportUrl) ?? last) - (rank.get(b.transportUrl) ?? last),
    );
  }, [installedAddons, order]);

  const flushOrder = useCallback(async () => {
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const urls = pending.current;
    pending.current = null;
    if (!urls) return;
    const saved = await saveOrderToAccount(authKey, urls).catch(() => false);
    if (alive.current && !saved)
      setMessage(t("The new order is saved on this TV, but didn't reach your Stremio account."));
  }, [authKey, t]);

  // Leaving the page must not lose a move that was about to be saved.
  const flush = useRef(flushOrder);
  flush.current = flushOrder;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void flush.current();
    };
  }, []);

  const run = async (key: string, work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    let note: string | null;
    try {
      note = await work();
    } catch (error) {
      note = t(error instanceof Error ? error.message : String(error));
    }
    if (!alive.current) return;
    setMessage(note);
    setBusy(null);
  };

  const install = (key: string, rawUrl: string) =>
    run(key, async () => {
      const parsed = parseAddonUrl(rawUrl);
      if (parsed.kind === "error") throw new Error(parsed.message);
      const manifest = await fetchManifestAt(parsed.url);
      if (manifest.behaviorHints?.configurationRequired) {
        setSetup({ name: manifest.name, url: manifestToConfigureUrl(parsed.url) });
        return t("{name} needs setting up first.", { name: manifest.name });
      }
      // A second link for the same add-on is its new set-up, so it takes the old one's place.
      const result = await installFromUrl(parsed.url);
      announce(manifest.id, true);
      return result.replaced
        ? t("{name} was updated.", { name: manifest.name })
        : t("{name} is ready.", { name: manifest.name });
    });

  const remove = (addon: ResolvedAddon, name: string) => {
    const id = addon.manifest?.id ?? addon.curated?.id;
    if (!id) return Promise.resolve();
    return run(addon.transportUrl, async () => {
      await flushOrder();
      await uninstallAddon(id, addon.transportUrl);
      announce(id, false);
      return t("{name} was removed.", { name });
    });
  };

  const move = (url: string, to: number) => {
    const shown = installed.map((addon) => addon.transportUrl);
    const next = moveItem(shown, shown.indexOf(url), to);
    if (next === shown) return;
    setOrder(next);
    saveOrderOnDevice(next);
    pending.current = next;
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void flushOrder(), ACCOUNT_SAVE_MS);
  };

  const toggle = (url: string) => {
    setAddonEnabled(url, !isAddonEnabled(url));
    redraw((n) => n + 1);
  };

  return {
    installed,
    installedIds,
    loading,
    busy,
    message,
    setup,
    closeSetup: () => setSetup(null),
    openSetup: (name: string, url: string) => setSetup({ name, url: manifestToConfigureUrl(url) }),
    install,
    remove,
    move,
    toggle,
    refetch,
  };
}
