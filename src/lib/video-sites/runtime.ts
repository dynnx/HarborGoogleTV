import type { SiteAbilities } from "@/lib/addon-formats/grayjay";
import { nativeSiteFetch } from "./native-fetch";
import { SiteError, SiteRunner } from "./site-runner";
import { readSavedState, sitesSync, subscribeSites, writeSavedState, type InstalledSite } from "./store";

const MAX_RUNNING = 3;
const IDLE_MS = 5 * 60_000;

type Slot = { key: string; runner: Promise<SiteRunner>; abilities?: Promise<SiteAbilities>; usedAt: number };

const slots = new Map<string, Slot>();
let sweep: number | null = null;

/** A change here means the running copy is out of date. */
const keyOf = (site: InstalledSite): string =>
  JSON.stringify([site.config.version, site.config.scriptUrl, site.script.length, site.settings]);

function stop(id: string): void {
  const slot = slots.get(id);
  if (!slot) return;
  slots.delete(id);
  void slot.runner.then((runner) => runner.dispose()).catch(() => {});
}

async function tidy(): Promise<void> {
  for (const [id, slot] of [...slots].sort((a, b) => a[1].usedAt - b[1].usedAt)) {
    const runner = await slot.runner.catch(() => null);
    if (runner?.busy() || slots.get(id) !== slot) continue;
    if (slots.size > MAX_RUNNING || Date.now() - slot.usedAt > IDLE_MS) stop(id);
  }
  if (!slots.size && sweep !== null) {
    window.clearInterval(sweep);
    sweep = null;
  }
}

subscribeSites(() => {
  for (const [id, slot] of [...slots]) {
    const site = sitesSync().find((s) => s.id === id);
    if (!site || keyOf(site) !== slot.key) stop(id);
  }
});

function slotOf(siteId: string): Slot {
  const site = sitesSync().find((s) => s.id === siteId);
  if (!site) throw new SiteError({ type: "Removed", message: "" });
  let slot = slots.get(siteId);
  if (!slot) {
    slot = {
      key: keyOf(site),
      usedAt: Date.now(),
      runner: readSavedState(site.id).then(
        (savedState) =>
          new SiteRunner(
            {
              id: site.id,
              name: site.config.name,
              config: site.config.raw,
              allowUrls: site.config.allowUrls,
              script: site.script,
              settings: site.settings,
              savedState,
            },
            nativeSiteFetch,
            { onState: (state) => void writeSavedState(site.id, state).catch(() => {}) },
          ),
      ),
    };
    slots.set(siteId, slot);
    sweep ??= window.setInterval(() => void tidy(), 60_000);
    void tidy();
  }
  slot.usedAt = Date.now();
  return slot;
}

/** Asks an installed site something, starting it first when it isn't running. */
export async function askSite<T>(
  siteId: string,
  method: string,
  request: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const slot = slotOf(siteId);
  const runner = await slot.runner;
  signal?.throwIfAborted();
  try {
    return await runner.call<T>(method, request, { signal });
  } catch (error) {
    // A plugin stuck in a loop stays stuck, so the next call gets a fresh one.
    if (
      error instanceof SiteError &&
      ["TooSlow", "Crashed"].includes(error.type) &&
      slots.get(siteId) === slot
    )
      stop(siteId);
    throw error;
  }
}

/** What the site can do. Asked once for as long as it runs. */
export function siteAbilities(siteId: string): Promise<SiteAbilities> {
  const slot = slotOf(siteId);
  slot.abilities ??= askSite<SiteAbilities>(siteId, "info").catch((error) => {
    slot.abilities = undefined;
    throw error;
  });
  return slot.abilities;
}
