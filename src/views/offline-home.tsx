import { ChevronLeft, Download, Play, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Poster } from "@/components/poster";
import { alertDialog } from "@/lib/dialog";
import { useDownloads } from "@/lib/download/downloads-store";
import { useT } from "@/lib/i18n";
import { useMangaDownloadGroups } from "@/lib/manga-downloads";
import { useMangaProgressList } from "@/lib/manga-progress";
import { setSavedMangaIntent, type SavedMangaIntent } from "@/lib/manga/read-intent";
import { setOfflineByChoice, useOfflineByChoice } from "@/lib/offline-mode";
import { useTabLocked } from "@/lib/parental";
import { readResumeMs } from "@/lib/resume";
import {
  savedChapters,
  savedManga,
  savedPlace,
  savedVideos,
  type SavedTitle,
} from "@/lib/saved-titles";
import { useSettings } from "@/lib/settings";
import { useLocalBackCapability } from "@/lib/use-local-back-capability";
import { useView } from "@/lib/view";
import { useDownloadActions } from "./downloads/download-actions";

/** Home and Manga without a connection: everything saved on this device, in one place. */
export function OfflineHome({
  first = "video",
  active = true,
  onRead,
  onReady,
}: {
  /** What to lead with. */
  first?: SavedTitle["kind"];
  active?: boolean;
  /** Opens chapters in the manga page's own reader. */
  onRead?: (intent: SavedMangaIntent) => void;
  onReady?: () => void;
}) {
  const t = useT();
  const { settings } = useSettings();
  const { openManga, setView } = useView();
  const { play } = useDownloadActions();
  const byChoice = useOfflineByChoice();
  const groups = useMangaDownloadGroups();
  const progress = useMangaProgressList();
  const videos = savedVideos(useDownloads());
  const mangaLocked = useTabLocked("manga");
  const manga = settings.mangaEnabled && !mangaLocked ? savedManga(groups) : [];
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opened = [...videos, ...manga].find((title) => title.key === openKey);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    rootRef.current?.scrollTo({ top: 0 });
  }, [openKey]);

  const inTitle = active && !!opened;
  useLocalBackCapability(inTitle);
  useEffect(() => {
    if (!inTitle) return;
    const back = (event: Event) => {
      event.preventDefault();
      setOpenKey(null);
    };
    window.addEventListener("harbor:local-back", back);
    return () => window.removeEventListener("harbor:local-back", back);
  }, [inTitle]);

  const open = async (title: SavedTitle, partId: string) => {
    if (busy) return;
    if (title.kind === "video") {
      const as = title.parts.find((part) => part.id === partId)?.watchAs;
      setBusy(true);
      try {
        await play(partId, readResumeMs(title.id, as?.season, as?.episode) > 0);
      } catch (error) {
        await alertDialog(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
      return;
    }
    const group = groups.find((one) => one.key === title.id);
    if (!group) return;
    const chapters = savedChapters(group);
    const place = progress.find((entry) => entry.id === title.id);
    const intent: SavedMangaIntent = {
      manga: { id: title.id, title: title.title, cover: title.poster },
      chapters,
      index: Math.max(
        0,
        chapters.findIndex((chapter) => chapter.id === partId),
      ),
      startPage:
        place?.chapterId === partId && !place.completed ? Math.max(0, place.page - 1) : undefined,
    };
    if (onRead) return onRead(intent);
    setSavedMangaIntent(intent);
    openManga(title.id);
  };

  /** What the big button opens: where the reader or viewer is, else the beginning. */
  const nextPart = (title: SavedTitle): string => {
    if (title.kind === "video") {
      const started = title.parts.find(
        ({ watchAs }) => readResumeMs(title.id, watchAs?.season, watchAs?.episode) > 0,
      );
      return (started ?? title.parts[0]).id;
    }
    const group = groups.find((one) => one.key === title.id);
    const chapters = group ? savedChapters(group) : [];
    const index = savedPlace(
      chapters,
      progress.find((entry) => entry.id === title.id),
    );
    return (chapters[index] ?? { id: title.parts[0].id }).id;
  };

  const shelves = [
    { kind: "video" as const, title: t("Movies and shows"), titles: videos },
    { kind: "manga" as const, title: t("Manga"), titles: manga },
  ].sort((a, b) => Number(b.kind === first) - Number(a.kind === first));
  const nothing = videos.length === 0 && manga.length === 0;

  return (
    <main
      ref={rootRef}
      className="flex-1 overflow-y-auto overflow-x-hidden bg-canvas px-12 pb-16 pt-28"
    >
      <header className="mb-9 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border border-edge-soft bg-elevated/40 px-6 py-5">
        <WifiOff size={22} strokeWidth={1.9} className="shrink-0 text-ink-subtle" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="text-[18px] font-semibold tracking-tight text-ink">
            {byChoice ? t("Offline mode is on") : t("You're offline")}
          </h1>
          <p className="text-[13.5px] leading-relaxed text-ink-muted">
            {nothing
              ? t("Nothing is saved on this device yet. Downloads show up here.")
              : t("Everything saved on this device is here.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView("downloads")}
            className="flex h-10 items-center gap-2 rounded-xl border border-edge-soft bg-elevated px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-raised"
          >
            <Download size={16} strokeWidth={2} />
            {t("Downloads")}
          </button>
          {byChoice && (
            <button
              type="button"
              onClick={() => setOfflineByChoice(false)}
              className="h-10 rounded-xl bg-ink px-4 text-[13.5px] font-semibold text-canvas transition-opacity hover:opacity-90"
            >
              {t("Go online")}
            </button>
          )}
        </div>
      </header>

      {opened ? (
        <SavedTitlePage
          title={opened}
          busy={busy}
          onBack={() => setOpenKey(null)}
          onNext={() => void open(opened, nextPart(opened))}
          onOpen={(partId) => void open(opened, partId)}
        />
      ) : (
        <div className="flex flex-col gap-10">
          {shelves.map(
            ({ kind, title, titles }) =>
              titles.length > 0 && (
                <section key={kind} className="flex flex-col gap-4">
                  <h2 className="text-[22px] font-medium tracking-tight text-ink">{title}</h2>
                  <div
                    className="grid gap-x-4 gap-y-7"
                    style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}
                  >
                    {titles.map((one) => (
                      <SavedCard
                        key={one.key}
                        title={one}
                        onOpen={() =>
                          one.parts.length === 1
                            ? void open(one, one.parts[0].id)
                            : setOpenKey(one.key)
                        }
                      />
                    ))}
                  </div>
                </section>
              ),
          )}
        </div>
      )}
    </main>
  );
}

function useAmount(title: SavedTitle): string | null {
  const t = useT();
  const n = title.parts.length;
  if (title.kind === "manga") return n === 1 ? t("{n} chapter", { n }) : t("{n} chapters", { n });
  if (!title.parts[0].watchAs) return null;
  return n === 1 ? title.parts[0].label : t("{n} episodes", { n });
}

function SavedCard({ title, onOpen }: { title: SavedTitle; onOpen: () => void }) {
  const amount = useAmount(title);
  return (
    <button type="button" onClick={onOpen} className="group flex w-full flex-col gap-2 text-start">
      <div className="relative w-full transition-transform duration-300 ease-out group-hover:-translate-y-1.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
        <Poster
          src={title.poster}
          seed={title.id}
          ratio="portrait"
          className="harbor-card-ring rounded-xl"
        />
      </div>
      <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">
        {title.title}
      </span>
      {amount && <span className="truncate text-[12px] text-ink-subtle">{amount}</span>}
    </button>
  );
}

function SavedTitlePage({
  title,
  busy,
  onBack,
  onNext,
  onOpen,
}: {
  title: SavedTitle;
  busy: boolean;
  onBack: () => void;
  onNext: () => void;
  onOpen: (partId: string) => void;
}) {
  const t = useT();
  const amount = useAmount(title);
  return (
    <section className="flex flex-col gap-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-10 items-center gap-1.5 self-start rounded-full border border-edge-soft ps-3 pe-4 text-[14px] text-ink-muted transition-colors hover:bg-elevated/60 hover:text-ink"
      >
        <ChevronLeft size={17} className="dir-icon" />
        {t("Back")}
      </button>
      <div className="flex items-end gap-6">
        <div className="w-[130px] shrink-0">
          <Poster src={title.poster} seed={title.id} className="rounded-xl ring-1 ring-edge-soft" />
        </div>
        <div className="flex min-w-0 flex-col items-start gap-3 pb-1">
          <div>
            <h2 className="text-[26px] font-semibold leading-tight tracking-tight text-ink">
              {title.title}
            </h2>
            {amount && <p className="mt-1 text-[13.5px] text-ink-muted">{amount}</p>}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onNext}
            className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-canvas transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Play size={16} fill="currentColor" />
            {title.kind === "manga" ? t("Read") : t("Play")}
          </button>
        </div>
      </div>
      <ul className="divide-y divide-edge-soft/60 overflow-hidden rounded-2xl border border-edge-soft bg-elevated/40">
        {title.parts.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpen(part.id)}
              className="w-full truncate px-5 py-3.5 text-start text-[14.5px] font-medium text-ink transition-colors hover:bg-elevated/70"
            >
              {part.label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
