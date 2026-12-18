import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Smartphone } from "lucide-react";
import {
  getBigPictureState,
  goBigPictureTab,
  popBigPicture,
  pushBigPicture,
} from "@/lib/big-picture";
import { useMangaFavorites } from "@/lib/manga-favorites";
import {
  listMangaProgress,
  recordMangaProgress,
  removeMangaProgressEntry,
  subscribeMangaProgress,
} from "@/lib/manga-progress";
import { getMangaReading } from "@/lib/manga-reading-state";
import { installedPluginsSync, loadInstalledPlugins } from "@/lib/manga/plugins";
import { linkedListing, linkListing } from "@/lib/manga/reading-links";
import { listMangaSources } from "@/lib/manga/sources";
import { getPlaybackPosition } from "@/lib/player/playback-clock";
import { useProfiles } from "@/lib/profiles";
import { readRemotePlayback } from "@/lib/remote/session";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { activeSegment } from "@/lib/skip-intro";
import { readSkipSegments } from "@/lib/skip-intro/segment-store";
import { readTyping, typeText, type LinkControl } from "@/lib/tv-link/control";
import {
  addLinkDevice,
  findLinkDevice,
  linkEnabled,
  linkId,
  linkPort,
  setLinkPort,
  subscribeLinkDevices,
} from "@/lib/tv-link/devices";
import {
  noteChanges,
  placeManga,
  removalKeys,
  syncManga,
  type MangaShelf,
  type Removals,
} from "@/lib/tv-link/manga";
import { LinkMonitor } from "@/lib/tv-link/monitor";
import { LinkPairing, type LinkCode } from "@/lib/tv-link/pairing";
import { linkAvailable, linkName, linkOnDesktop, startLink, tellDevice } from "@/lib/tv-link/port";
import { desktopControl, openListing } from "@/lib/tv-link/desktop";
import { createLinkRouter, type LinkGate, type LinkOpen } from "@/lib/tv-link/router";
import { linkIdentity } from "@/lib/tv-link/vault";
import { useView } from "@/lib/view";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { useSharedLinkSync } from "./sync-host";
import type { LinkSync } from "./use-link-sync";
import { BP_NOTHING_TO_PLAY } from "../bp-stream-dialogs";

const REMOVALS_KEY = "harbor.tvlink.removals.v1.";
const OPEN_WAIT_MS = 45_000;
const NOTICE_MS = 5_000;

function readRemovals(pid: string): Removals {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(REMOVALS_KEY + pid) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Removals) : {};
  } catch {
    return {};
  }
}

function saveRemovals(pid: string, next: Removals): void {
  try {
    localStorage.setItem(REMOVALS_KEY + pid, JSON.stringify(next));
  } catch {
    /* the next sync tries again */
  }
}

/** Keeps the titles on both lists, so what is taken off here is taken off the iPhone too. */
function useMangaShelf() {
  const { activeId } = useProfiles();
  const pid = activeId ?? "default";
  const favorites = useMangaFavorites();
  const latest = useRef({ pid, favorites });
  latest.current = { pid, favorites };
  const before = useRef<{ pid: string; r: string[][]; f: string[][] } | null>(null);

  const shelf = useRef<MangaShelf | null>(null);
  // Follows live in React state, which a sync changes faster than it renders.
  const follows = useRef(favorites.items);
  follows.current = favorites.items;
  shelf.current ??= {
    reading: () => listMangaProgress(latest.current.pid),
    saveReading: (entry) => recordMangaProgress(latest.current.pid, entry),
    dropReading: (id) => removeMangaProgressEntry(latest.current.pid, id),
    follows: () => [...follows.current.values()],
    addFollow: (entry) => {
      const sourceId = entry.sourceId ?? "";
      if (!latest.current.favorites.toggle({ ...entry, sourceId }).ok) return;
      follows.current = new Map(follows.current).set(entry.id, {
        ...entry,
        sourceId,
        addedAt: Date.now(),
      });
    },
    dropFollow: (entry) => {
      if (!latest.current.favorites.toggle({ id: entry.id, sourceId: entry.sourceId ?? "" }).ok)
        return;
      const next = new Map(follows.current);
      next.delete(entry.id);
      follows.current = next;
    },
    removals: () => readRemovals(latest.current.pid),
    saveRemovals: (next) => saveRemovals(latest.current.pid, next),
    listing: linkedListing,
    link: linkListing,
    sources: () =>
      new Set([
        ...listMangaSources().map((source) => source.id),
        ...installedPluginsSync().map((plugin) => plugin.id),
      ]),
  };

  const note = useRef(() => {});
  note.current = () => {
    const held = shelf.current!;
    const next = {
      pid: latest.current.pid,
      r: held.reading().map((entry) => removalKeys(held, "r", entry.id)),
      f: held.follows().map((entry) => removalKeys(held, "f", entry.id)),
    };
    const last = before.current;
    before.current = next;
    // Another profile's lists are not a change to these.
    if (!last || last.pid !== next.pid) return;
    const removals = noteChanges(
      [...last.r, ...last.f],
      [...next.r, ...next.f],
      readRemovals(next.pid),
      Date.now(),
    );
    if (removals) saveRemovals(next.pid, removals);
  };
  useEffect(() => {
    note.current();
    return subscribeMangaProgress(() => note.current());
  }, []);
  useEffect(() => note.current(), [pid, favorites.items]);

  return shelf.current;
}

/**
 * Harbor on an iPhone as the remote of this television or computer, the way it works with an
 * Apple TV. Draws nothing but the pairing code.
 */
export function PhoneLink() {
  const enabled = useSyncExternalStore(subscribeLinkDevices, linkEnabled, linkEnabled);
  const sync = useSharedLinkSync();
  return linkAvailable() && enabled && sync ? <BpPhoneLinkHost sync={sync} /> : null;
}

function BpPhoneLinkHost({ sync }: { sync: LinkSync }) {
  const t = useBpT();
  const studio = useBpStudio();
  const { activeId, activeProfile, pickerOpen } = useProfiles();
  const { exitPlayer, openManga: showManga } = useView();
  const { settings, update } = useSettings();
  const shelf = useMangaShelf();
  const [code, setCode] = useState<LinkCode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const gate: LinkGate =
    activeId == null || pickerOpen ? "profile" : activeProfile?.kid ? "kids" : "open";
  const live = useRef({ gate, exitPlayer, showManga, activeId, settings, update, t });
  live.current = { gate, exitPlayer, showManga, activeId, settings, update, t };

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    let opening = 0;
    const desktop = linkOnDesktop();
    const place = desktop ? "Mac" : "TV";
    const nothingStarted = `Nothing started on the ${place}. Pick a source there.`;
    void loadInstalledPlugins().catch(() => {});

    const monitor = new LinkMonitor({
      binding: readRemotePlayback,
      position: getPlaybackPosition,
      skip: () => activeSegment(readSkipSegments(), getPlaybackPosition()),
      stop: () => live.current.exitPlayer(),
      typing: readTyping,
      kind: desktop ? "mac" : "googletv",
    });
    const pairing = new LinkPairing({
      show: (next) => {
        if (next) SFX.open();
        setCode(next);
      },
      add: (id, name, key) => {
        const { gate, activeId } = live.current;
        return addLinkDevice(id, name, {
          ...(gate === "open" && activeId ? { profile: activeId } : {}),
          ...(key ? { key } : {}),
        });
      },
      key: async () => (await linkIdentity()).publicKey,
      paired: (name) => setNotice(live.current.t("{name} can now control Harbor", { name })),
    });

    /** Waits for what the phone sent to be on screen; `ready` says when it is. */
    const follow = (ready: () => boolean, failure: string) => {
      window.clearInterval(opening);
      const until = Date.now() + OPEN_WAIT_MS;
      opening = window.setInterval(() => {
        const done = ready();
        if (!done && Date.now() < until) return;
        window.clearInterval(opening);
        monitor.finishOpening(done ? null : failure);
      }, 300);
    };

    const nothing = () => {
      if (!monitor.isOpening()) return;
      window.clearInterval(opening);
      monitor.finishOpening(nothingStarted);
    };
    window.addEventListener(BP_NOTHING_TO_PLAY, nothing);

    const open = (request: LinkOpen) => {
      monitor.setOpening({ title: request.title, poster: request.poster });
      const last = readRemotePlayback()?.src ?? null;
      live.current.exitPlayer();
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("harbor:remote-open", {
            detail: {
              action: "playMeta",
              metaId: request.id,
              metaType: request.type,
              name: request.title,
              poster: request.poster ?? undefined,
              season: request.season ?? undefined,
              episode: request.episode ?? undefined,
            },
          }),
        );
      }, 60);
      let seek = request.position;
      follow(() => {
        const now = readRemotePlayback();
        if (!now?.src || now.src === last) return false;
        if (seek === null) return true;
        // The phone knows where it was left; the television may not.
        if (now.snap.status !== "playing" && now.snap.status !== "paused") return false;
        if (seek < now.snap.durationSec - 30 && Math.abs(getPlaybackPosition() - seek) > 20) {
          if (now.room) now.room.seekTo(seek);
          else now.bridge?.seek(seek);
        }
        seek = null;
        return true;
      }, nothingStarted);
    };

    const openManga = (body: Record<string, unknown>): boolean => {
      const listing = placeManga(body, shelf);
      if (!listing) return false;
      monitor.setOpening({ title: listing.title, poster: listing.cover ?? null });
      live.current.exitPlayer();
      const last = getMangaReading();
      window.setTimeout(() => {
        const { active, stack } = getBigPictureState();
        if (desktop && !active) {
          const { activeId: profile, showManga: show } = live.current;
          openListing(listing, profile ?? "default", show);
          return;
        }
        const top = stack[stack.length - 1];
        // The same page on top would stay as it is instead of opening the chapter.
        if (top?.kind === "manga-title" && top.listing.key === listing.key) popBigPicture();
        window.setTimeout(() => pushBigPicture({ kind: "manga-title", listing, resume: true }), 60);
      }, 60);
      follow(() => {
        const now = getMangaReading();
        return now !== null && now !== last;
      }, `No source on the ${place} has “${listing.title}”.`);
      return true;
    };

    const install = async (addresses: string[]): Promise<Record<string, unknown>> => {
      const { installSeanime, lookUpSeanime } = await import("@/lib/manga/seanime/install");
      const added: string[] = [];
      const failed: Array<{ url: string; message: string }> = [];
      for (const url of addresses) {
        try {
          if (!url.startsWith("https://")) throw new Error("That isn't a web address.");
          const found = await lookUpSeanime(url);
          if (found.length !== 1) throw new Error("That link is a list, not one extension.");
          added.push((await installSeanime(found[0])).name);
        } catch (error) {
          failed.push({ url, message: error instanceof Error ? error.message : String(error) });
        }
      }
      if (added.length > 0 && !live.current.settings.mangaEnabled)
        live.current.update({ mangaEnabled: true });
      const extensions = [...shelf.sources()].flatMap((id) =>
        id.startsWith("sx-") ? [id.slice(3)] : [],
      );
      return { added, failed, extensions };
    };

    const television: Omit<LinkControl, "type"> = {
      press: (key) => tellDevice({ c: "key", key }),
      page: goBigPictureTab,
      volume: (step) => tellDevice({ c: "volume", step }),
      // Down leaves the field from where the ring is; a blur first would lose its place.
      done: () => tellDevice({ c: "key", key: "down" }),
    };
    const device = desktop ? desktopControl : television;
    const control: LinkControl = {
      ...device,
      page: (page) => {
        // Nobody has said whose pages these are yet.
        if (live.current.gate === "profile") return;
        live.current.exitPlayer();
        window.setTimeout(() => device.page(page), 60);
      },
      type: typeText,
    };

    const router = createLinkRouter({
      info: () => ({ id: linkId(), name: linkName() }),
      place,
      pairing,
      device: findLinkDevice,
      monitor,
      control,
      gate: () => live.current.gate,
      open,
      sync: sync.answer,
      vault: sync.vault,
      manga: { sync: (body) => syncManga(body, shelf), open: openManga, install },
    });
    const stop = startLink({
      id: linkId(),
      port: linkPort(),
      onPort: setLinkPort,
      route: router.route,
    });
    return () => {
      window.removeEventListener(BP_NOTHING_TO_PLAY, nothing);
      window.clearInterval(opening);
      router.stop();
      pairing.end();
      stop();
    };
  }, [shelf, sync]);

  if (!code && !notice) return null;
  return createPortal(
    <div
      role="status"
      className={`pointer-events-none fixed end-[5vw] top-[6vh] z-[1500] flex items-center gap-[clamp(14px,1.4vw,26px)] bg-elevated px-[clamp(20px,2vw,38px)] py-[clamp(14px,2vh,28px)] text-ink ${
        studio
          ? "rounded-[16px]"
          : "rounded-[clamp(14px,1.6vh,22px)] shadow-[0_24px_70px_-20px_rgba(0,0,0,0.9)]"
      }`}
    >
      <Smartphone
        className="h-[clamp(28px,4vh,46px)] w-[clamp(28px,4vh,46px)] shrink-0"
        strokeWidth={1.8}
      />
      {code ? (
        <span className="flex flex-col gap-[4px]">
          <span className="text-[clamp(14px,1.9vh,22px)] font-semibold text-ink-muted">
            {t("Type this code on {name}", { name: code.device })}
          </span>
          <span
            className={`leading-none tabular-nums ${
              studio
                ? "text-[clamp(34px,5.6vh,64px)] font-semibold tracking-[0.08em]"
                : "font-mono text-[clamp(38px,6.4vh,76px)] font-bold tracking-[0.18em]"
            }`}
          >
            {code.code}
          </span>
        </span>
      ) : (
        <span className="text-[clamp(16px,2.2vh,26px)] font-semibold">{notice}</span>
      )}
    </div>,
    document.body,
  );
}
