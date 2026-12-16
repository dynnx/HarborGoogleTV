import { useEffect, useSyncExternalStore } from "react";
import { meta as fetchMeta } from "@/lib/cinemeta";
import { emitListToast } from "@/components/lists/list-toast";
import { useT } from "@/lib/i18n";
import { getReminder } from "@/lib/reminders";
import type { LibraryItem } from "@/lib/stremio";

/** "off", or how many minutes before an episode comes out to say so. */
export type EpisodeNotice = "off" | "0" | "15" | "60" | "1440";

const KEY = "harbor.episodeNotices.v1";
const TOLD_KEY = "harbor.episodeNotices.told.v1";
const EVERY_MS = 10 * 60_000;
const LATE_MS = 36 * 60 * 60_000;
const REFRESH_MS = 6 * 60 * 60_000;
const MAX_SERIES = 40;
const CHOICES: EpisodeNotice[] = ["off", "0", "15", "60", "1440"];

const listeners = new Set<() => void>();

export function episodeNotice(): EpisodeNotice {
  const saved = localStorage.getItem(KEY) as EpisodeNotice | null;
  return saved && CHOICES.includes(saved) ? saved : "off";
}

export function setEpisodeNotice(value: EpisodeNotice): void {
  localStorage.setItem(KEY, value);
  if (value !== "off" && "Notification" in window && Notification.permission === "default")
    void Notification.requestPermission();
  for (const listener of listeners) listener();
}

export function useEpisodeNotice(): EpisodeNotice {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, episodeNotice);
}

type Release = { key: string; name: string; season: number; episode: number; at: number };
const releases = new Map<string, { at: number; list: Release[] }>();

async function upcoming(item: LibraryItem): Promise<Release[]> {
  const hit = releases.get(item._id);
  if (hit && Date.now() - hit.at < REFRESH_MS) return hit.list;
  const meta = await fetchMeta("series", item._id).catch(() => null);
  if (!meta) return hit?.list ?? [];
  const list = (meta.videos ?? []).flatMap((video) => {
    const at = Date.parse(video.released ?? video.firstAired ?? "");
    const season = video.season ?? 0;
    const episode = video.episode ?? video.number ?? 0;
    if (!Number.isFinite(at) || at < Date.now() - LATE_MS || !season || !episode) return [];
    return [
      { key: `${item._id}:${season}:${episode}`, name: item.name ?? "", season, episode, at },
    ];
  });
  releases.set(item._id, { at: Date.now(), list });
  return list;
}

function readTold(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((one) => typeof one === "string") : [];
  } catch {
    return [];
  }
}

/** Tells about new episodes of the series being watched. Shows with their own reminder are left to it. */
export function useEpisodeNotices(items: LibraryItem[]): void {
  const t = useT();
  const choice = useEpisodeNotice();
  const ids = items
    .filter((item) => item.type === "series" && item._id.startsWith("tt"))
    .slice(0, MAX_SERIES);
  const signature = ids.map((item) => item._id).join(",");

  useEffect(() => {
    if (choice === "off" || !signature) return;
    const lead = Number(choice) * 60_000;
    let stopped = false;
    const check = async () => {
      for (const item of ids) {
        if (stopped) return;
        if (getReminder(item._id)?.episodes) continue;
        const list = await upcoming(item);
        if (stopped) return;
        const now = Date.now();
        const due = list.filter((one) => one.at - lead <= now && now - one.at < LATE_MS);
        const told = readTold();
        const fresh = due.filter((one) => !told.includes(one.key));
        if (!fresh.length) continue;
        localStorage.setItem(
          TOLD_KEY,
          JSON.stringify([...told, ...fresh.map((one) => one.key)].slice(-500)),
        );
        const first = fresh[0];
        const body =
          fresh.length > 1
            ? t("{n} new episodes", { n: fresh.length })
            : first.at <= now
              ? t("S{s} E{e} is out now", { s: first.season, e: first.episode })
              : t("S{s} E{e} comes out {when}", {
                  s: first.season,
                  e: first.episode,
                  when: new Date(first.at).toLocaleString(undefined, {
                    weekday: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  }),
                });
        if ("Notification" in window && Notification.permission === "granted")
          new Notification(first.name, { body, silent: true });
        emitListToast(`${first.name}: ${body}`);
      }
    };
    const begin = window.setTimeout(() => void check(), 30_000);
    const timer = window.setInterval(() => void check(), EVERY_MS);
    return () => {
      stopped = true;
      window.clearTimeout(begin);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice, signature]);
}
