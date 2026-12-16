import { useEffect, useRef } from "react";
import { sendDesktopNotification } from "@/lib/calendar";
import { shareDeepLink } from "@/lib/deep-link";
import { useT } from "@/lib/i18n";
import { resumeChapters } from "@/lib/manga/api";
import {
  CHECK_EVERY_MS,
  checkNewChapters,
  followedTitles,
  readUpdates,
  unreadOf,
} from "@/lib/manga/new-chapters";
import { linkedListings } from "@/lib/manga/reading-links";
import { ensureMangaSources, hasAnyMangaSource } from "@/lib/manga/sources";
import { useMangaFavorites } from "@/lib/manga-favorites";
import { listMangaProgress, listReadMangaChapters } from "@/lib/manga-progress";
import { isOffline } from "@/lib/offline-mode";
import { useTabLocked } from "@/lib/parental";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";

const FIRST_LOOK_MS = 40_000;
// How often the clock is looked at. A computer that slept catches up this soon.
const LOOK_EVERY_MS = 10 * 60_000;
const NOTIFIED_AT_ONCE = 3;

let checking = false;

/** Looks for new chapters of the manga being read or saved, every three hours. */
export function MangaUpdatesRunner() {
  const t = useT();
  const { settings } = useSettings();
  const { activeId, activeProfile } = useProfiles();
  const { items } = useMangaFavorites();
  const mangaLocked = useTabLocked("manga");
  const on = settings.mangaEnabled && !activeProfile?.kid && !mangaLocked;
  const pid = activeId ?? "default";
  const latest = useRef({ t, items, notify: settings.mangaChapterAlerts });
  latest.current = { t, items, notify: settings.mangaChapterAlerts };

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    const look = async () => {
      if (checking || isOffline()) return;
      if (Date.now() - readUpdates(pid).checkedAt < CHECK_EVERY_MS) return;
      checking = true;
      try {
        await ensureMangaSources();
        const progress = listMangaProgress(pid);
        const titles = followedTitles(
          progress,
          latest.current.items.values(),
          linkedListings(),
          Date.now(),
        );
        if (stopped || titles.length === 0 || !hasAnyMangaSource()) return;
        const found = await checkNewChapters({
          pid,
          titles,
          chaptersOf: resumeChapters,
          isRead: (id, chapter) =>
            unreadOf(
              { id, title: "", base: 0, chapters: [chapter], foundAt: 0 },
              new Set(listReadMangaChapters(pid, id)),
              progress.find((entry) => entry.id === id),
            ).length === 0,
        });
        const { t: say, notify } = latest.current;
        if (stopped || !notify) return;
        for (const { title, chapters } of found.slice(0, NOTIFIED_AT_ONCE)) {
          const newest = chapters.at(-1)?.n ?? 0;
          await sendDesktopNotification(
            title.title,
            chapters.length === 1
              ? say("Chapter {n} is out", { n: newest })
              : say("{n} new chapters, up to {latest}", { n: chapters.length, latest: newest }),
            shareDeepLink("manga", title.id),
            title.cover,
          );
        }
        const rest = found.length - NOTIFIED_AT_ONCE;
        if (rest > 0)
          await sendDesktopNotification(
            "Harbor",
            say("{n} more titles have new chapters", { n: rest }),
          );
      } finally {
        checking = false;
      }
    };
    const run = () => void look().catch(() => {});
    const first = window.setTimeout(run, FIRST_LOOK_MS);
    const every = window.setInterval(run, LOOK_EVERY_MS);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [on, pid]);

  return null;
}
