import { EyeOff, X } from "lucide-react";
import { useMemo, useRef, useSyncExternalStore } from "react";
import { RailChevron } from "@/components/nav-arrow";
import { Poster } from "@/components/poster";
import { useT } from "@/lib/i18n";
import {
  dismissUpdate,
  readUpdates,
  subscribeUpdates,
  unreadOf,
  type MangaUpdate,
} from "@/lib/manga/new-chapters";
import { useMangaFavorites } from "@/lib/manga-favorites";
import { listReadMangaChapters, useMangaProgressList } from "@/lib/manga-progress";
import { useProfiles } from "@/lib/profiles";
import { useMangaContext } from "@/lib/use-manga-context";

/** Titles being read or saved that have chapters waiting. */
export function MangaNewChapters({ onOpen }: { onOpen: (mangaId: string) => void }) {
  const t = useT();
  const { activeId } = useProfiles();
  const pid = activeId ?? "default";
  const progress = useMangaProgressList();
  const { items: favorites } = useMangaFavorites();
  const raw = useSyncExternalStore(subscribeUpdates, () =>
    localStorage.getItem(`harbor.manga.updates.v1.${pid}`),
  );
  const waiting = useMemo(
    () =>
      readUpdates(pid)
        .updates.flatMap((update) => {
          const place = progress.find((entry) => entry.id === update.id);
          if (!place && !favorites.has(update.id)) return [];
          const unread = unreadOf(update, new Set(listReadMangaChapters(pid, update.id)), place);
          return unread.length > 0 ? [{ update, unread }] : [];
        })
        .sort((a, b) => b.update.foundAt - a.update.foundAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [raw, pid, progress, favorites],
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  if (waiting.length === 0) return null;
  const scrollBy = (dir: number) =>
    scrollRef.current?.scrollBy({ left: dir * 340, behavior: "smooth" });
  return (
    <section className="mb-9 flex flex-col gap-3.5">
      <h2 className="text-[22px] font-medium tracking-tight text-ink">{t("New chapters")}</h2>
      <div className="relative">
        <div
          ref={scrollRef}
          className="flex gap-3.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [overflow-anchor:none] [overscroll-behavior-x:contain]"
          style={{ contain: "layout style", transform: "translateZ(0)" }}
        >
          {waiting.map(({ update, unread }) => (
            <UpdateCard
              key={update.id}
              update={update}
              numbers={unread.map((chapter) => chapter.n)}
              onOpen={() => onOpen(update.id)}
              onDismiss={() => dismissUpdate(pid, update.id)}
            />
          ))}
        </div>
        {waiting.length > 3 && (
          <>
            <RailChevron side="left" visible onClick={() => scrollBy(-1)} outset={44} size={44} />
            <RailChevron side="right" visible onClick={() => scrollBy(1)} outset={44} size={44} />
          </>
        )}
      </div>
    </section>
  );
}

function UpdateCard({
  update,
  numbers,
  onOpen,
  onDismiss,
}: {
  update: MangaUpdate;
  numbers: number[];
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const context = useMangaContext(update, {
    open: onOpen,
    extra: () => [
      {
        id: `manga:dismiss-new:${update.id}`,
        icon: <EyeOff size={16} />,
        label: t("Hide these new chapters"),
        run: onDismiss,
      },
    ],
  });
  return (
    <div className="group relative w-[310px] shrink-0">
      <button
        ref={context.ref}
        type="button"
        onClick={onOpen}
        className="flex w-full items-stretch gap-3.5 rounded-2xl border border-edge-soft/60 bg-elevated/40 p-3 text-start transition-[transform,background-color] duration-200 hover:bg-elevated/70 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        <div className="w-[68px] shrink-0">
          <Poster
            src={update.cover}
            seed={update.id}
            className="rounded-lg ring-1 ring-edge-soft"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink">
            {update.title}
          </p>
          <p className="text-[14px] font-semibold text-accent">
            {numbers.length === 1
              ? t("Chapter {n}", { n: numbers[0] })
              : t("{n} new chapters", { n: numbers.length })}
          </p>
          {numbers.length > 1 && (
            <p className="text-[12.5px] tabular-nums text-ink-muted">
              {t("Ch. {first} to {last}", { first: numbers[0], last: numbers.at(-1) ?? 0 })}
            </p>
          )}
        </div>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("Hide these new chapters")}
        className="absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-canvas/70 text-ink-subtle opacity-0 backdrop-blur-sm transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
      >
        <X size={13} strokeWidth={2.4} />
      </button>
    </div>
  );
}
