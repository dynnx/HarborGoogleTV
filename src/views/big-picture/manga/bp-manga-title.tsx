import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Check, CheckCheck, Heart, ListPlus, RotateCcw } from "lucide-react";
import { useAnilist } from "@/lib/anilist/provider";
import type { MediaListStatus } from "@/lib/anilist/types";
import { pushBigPicture } from "@/lib/big-picture";
import {
  MANGA_LIST_STATUSES,
  mangaListStatus,
  setMangaListStatus,
} from "@/lib/manga/anilist-status";
import { fetchListing, findListing, type MangaListing } from "@/lib/manga/directory";
import { linkedListing, linkListing } from "@/lib/manga/reading-links";
import { coverage, readableChapters, type SourceRow } from "@/lib/manga/source-match";
import { mangaTitleKey } from "@/lib/manga/title";
import type { MangaChapter } from "@/lib/manga/model";
import { markMangaChapterRead, markMangaReadThrough } from "@/lib/manga/read-through";
import { setMangaReadingPrefs, useMangaReadingPrefs } from "@/lib/manga/reading-prefs";
import { chapterName, startFrom, type ReadingStart } from "@/lib/manga/tv-reader";
import { useMangaFavorites } from "@/lib/manga-favorites";
import {
  removeMangaChapterRead,
  removeMangaProgressEntry,
  useReadMangaChapterIds,
} from "@/lib/manga-progress";
import { useProfiles } from "@/lib/profiles";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { observe } from "@/lib/visibility";
import { BP_ACTION_RING, BP_ACTION_SOLID } from "../bp-action-style";
import { useBpNoTitle } from "../bp-focus-meta";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpLibraryFilters } from "../bp-library-filters";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BpsButton, BpsButtonRow, BpsSkeleton, useBpStudio } from "../studio";
import { setBpFocus } from "../use-bp-focus";
import { bpShowTop } from "../extensions/bp-room";
import { BpMangaChapterMenu } from "./bp-manga-chapter-menu";
import { bpMangaFacts } from "./bp-manga-facts";
import { bpChapterLabel } from "./bp-manga-label";
import { BpMangaReader } from "./bp-manga-reader";
import { focusBpManga } from "./use-bp-manga";
import { useBpMangaTitle } from "./use-bp-manga-title";

const PAGE = 60;

function sourceStatus(row: SourceRow, language: string, t: ReturnType<typeof useBpT>): string {
  if (row.state.kind === "looking") return t("Looking…");
  if (row.state.kind === "missing") return t("Doesn't have it");
  if (row.state.kind === "failed") return t("Not answering");
  const { count, latest } = coverage(readableChapters(row.state.chapters, language));
  return latest > 0
    ? t("{n} chapters · up to {latest}", { n: count, latest })
    : t("{n} chapters", { n: count });
}

const CHAPTER_GRID = "grid gap-[clamp(8px,0.8vw,16px)]";
const CHAPTER_COLUMNS = {
  gridTemplateColumns: "repeat(auto-fill, minmax(clamp(230px, 21vw, 420px), 1fr))",
};

function Buttons({ children }: { children: ReactNode }) {
  const studio = useBpStudio();
  return studio ? (
    <BpsButtonRow wrap>{children}</BpsButtonRow>
  ) : (
    <BpChipRow flush>{children}</BpChipRow>
  );
}

function Choice({ label, icon, selected, restoreKey, onSelect }: Parameters<typeof BpChip>[0]) {
  const studio = useBpStudio();
  return studio ? (
    <BpsButton icon={icon} restoreKey={restoreKey} onSelect={onSelect}>
      {label}
    </BpsButton>
  ) : (
    <BpChip
      label={label}
      icon={icon}
      selected={selected}
      restoreKey={restoreKey}
      onSelect={onSelect}
    />
  );
}

export function BpMangaTitle({
  listing: given,
  resume,
}: {
  listing: MangaListing;
  resume?: boolean;
}) {
  useBpNoTitle();
  const t = useBpT();
  const studio = useBpStudio();
  const [listing, setListing] = useState(given);
  const { activeId, activeProfile } = useProfiles();
  const pid = activeId ?? "default";
  const state = useBpMangaTitle(listing);
  const { chosen, rows, places } = state;
  const favorites = useMangaFavorites();
  const anilist = useAnilist();
  const [status, setStatus] = useState<MediaListStatus | null | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reading, setReading] = useState<ReadingStart | null>(null);
  const read = useReadMangaChapterIds(chosen?.manga.id);
  const [shown, setShown] = useState(PAGE);
  const { newestFirst } = useMangaReadingPrefs();
  const [unreadOnly, setUnreadOnly] = useState(false);
  // While marking, OK on a chapter opens its choices instead of the chapter.
  const [marking, setMarking] = useState(false);
  const [asking, setAsking] = useState<{ chapter: MangaChapter; index: number } | null>(null);
  const cover = useProxiedImageSrc(listing.cover);
  const banner = useProxiedImageSrc(listing.banner);

  // A card from a source or an old reading place carries little: AniList fills in the rest.
  useEffect(() => {
    focusBpManga(given);
    if (given.id > 0 && given.synopsis && given.genres.length > 0) return;
    let stopped = false;
    const full =
      given.id > 0 ? fetchListing(given.id) : findListing([given.title, ...given.altTitles]);
    full
      .then((next) => {
        if (stopped || !next) return;
        // Same key, so the sources already asked keep their answers.
        setListing({
          ...next,
          key: given.key,
          altTitles: [...new Set([...next.altTitles, given.title])].filter(
            (name) => name !== next.title,
          ),
          cover: next.cover ?? given.cover,
        });
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [given]);

  useEffect(() => {
    if (!anilist.isConnected || listing.id <= 0) return;
    let stopped = false;
    mangaListStatus(listing.id)
      .then((next) => {
        if (!stopped) setStatus(next);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [anilist.isConnected, listing.id]);

  const start = useMemo(
    () => (chosen ? startFrom(chosen.chapters, places[0]) : null),
    [chosen, places],
  );

  const resumed = useRef(!resume);
  useEffect(() => {
    if (resumed.current || !start) return;
    resumed.current = true;
    setReading(start);
  }, [start]);

  const names = new Set([listing.title, ...listing.altTitles].map(mangaTitleKey).filter(Boolean));
  const followedEntry = [...favorites.items.values()].find((fav) => {
    const link = linkedListing(fav.id);
    return link ? link.key === listing.key : names.has(mangaTitleKey(fav.title));
  });
  const follow = () => {
    const id = followedEntry?.id ?? chosen?.manga.id ?? (listing.id > 0 ? `al::${listing.id}` : "");
    if (!id) return;
    if (!followedEntry) linkListing(id, listing);
    favorites.toggle({
      id,
      title: listing.title,
      altTitle: listing.altTitles[0],
      cover: listing.cover,
      sourceId: followedEntry ? followedEntry.sourceId : chosen?.id,
    });
  };

  const primary: { label: string; press: (() => void) | null } = (() => {
    if (chosen && start) {
      const label = bpChapterLabel(chosen.chapters[start.index], t);
      return {
        label: places.length > 0 ? t("Continue {chapter}", { chapter: label }) : t("Start reading"),
        press: () => setReading(start),
      };
    }
    if (state.ready && !state.any)
      return {
        label: t("Add a source"),
        press: () => pushBigPicture({ kind: "manga-sources" }),
      };
    if (state.settled)
      return rows.some((row) => row.state.kind === "failed")
        ? { label: t("Try again"), press: state.recheck }
        : {
            label: t("No source has it"),
            press: () => pushBigPicture({ kind: "manga-sources" }),
          };
    return { label: t("Finding sources…"), press: null };
  })();

  const chapters = useMemo(() => {
    const list = (chosen?.chapters ?? [])
      .map((chapter, index) => ({ chapter, index }))
      .filter(({ chapter }) => !unreadOnly || !(chapter.serverRead || read.has(chapter.id)));
    return newestFirst ? list.reverse() : list;
  }, [chosen, newestFirst, unreadOnly, read]);
  useEffect(() => setShown(PAGE), [chosen?.id, newestFirst, unreadOnly]);

  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    return observe(el, (visible) => {
      if (visible) setShown((n) => n + PAGE);
    });
  }, [chosen?.id, newestFirst, unreadOnly]);

  const mark = (how: "read" | "unread" | "through") => {
    if (!asking || !chosen) return;
    const manga = {
      id: chosen.manga.id,
      title: listing.title,
      cover: listing.cover,
      sourceId: chosen.id,
    };
    const label = (one: MangaChapter) => bpChapterLabel(one, t);
    if (how === "unread") removeMangaChapterRead(pid, manga.id, asking.chapter.id);
    else
      (how === "read" ? markMangaChapterRead : markMangaReadThrough)(
        pid,
        manga,
        chosen.chapters,
        asking.chapter,
        label,
      );
    setAsking(null);
    if (!unreadOnly || how === "unread") return;
    // The chapter leaves the list, so the nearest one left takes over the focus.
    const at = chapters.findIndex((one) => one.chapter.id === asking.chapter.id);
    const near = [...chapters.slice(at + 1), ...chapters.slice(0, at).reverse()].find(
      (one) => how === "read" || one.index > asking.index,
    );
    requestAnimationFrame(() => {
      const next = [...document.querySelectorAll<HTMLElement>("[data-bp-restore-key]")].find(
        (one) => one.dataset.bpRestoreKey === `manga-chapter:${near?.chapter.id}`,
      );
      if (next) setBpFocus(next, { silent: true });
    });
  };

  const root = document.querySelector("[data-bp-root]");
  if (activeProfile?.kid) return null;
  const statusLabel = MANGA_LIST_STATUSES.find((s) => s.id === status)?.label;

  return (
    <div className="relative flex h-full flex-col">
      {banner && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[60vh] bg-cover bg-center opacity-25"
          style={{
            backgroundImage: `url("${banner}")`,
            WebkitMaskImage: "linear-gradient(to bottom, #000 30%, transparent)",
          }}
        />
      )}
      <div
        data-bp-scroll-y
        onFocusCapture={bpShowTop}
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[var(--bp-page-top)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div
          className={`flex flex-col ${
            studio ? "gap-[var(--bp-row-gap)]" : "gap-[clamp(16px,2.6vh,34px)]"
          }`}
        >
          <header data-bp-rail-row="0" className="flex gap-[clamp(18px,2.4vw,48px)]">
            <div
              className="relative h-[clamp(210px,46vh,540px)] shrink-0 overflow-hidden rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)]"
              style={{ aspectRatio: "2 / 3" }}
            >
              {cover ? (
                <img src={cover} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="grid h-full place-items-center text-ink-subtle">
                  <BookOpen size={40} strokeWidth={1.5} />
                </span>
              )}
            </div>
            <div className="flex min-w-0 max-w-[74ch] flex-1 flex-col gap-[clamp(6px,1vh,14px)]">
              <h1 className="line-clamp-2 font-display text-[clamp(24px,4.6vh,62px)] font-semibold leading-[1.06] tracking-[-0.02em] text-ink">
                {listing.title}
              </h1>
              {listing.altTitles[0] && (
                <p className="truncate text-[clamp(12px,1.7vh,20px)] text-ink-subtle [[data-bp-studio]_&]:text-[clamp(13.5px,1.95vh,21px)]">
                  {listing.altTitles[0]}
                </p>
              )}
              <p className="text-[clamp(13px,1.8vh,21px)] font-semibold text-ink-muted [[data-bp-studio]_&]:text-[clamp(14px,2vh,22px)] [[data-bp-studio]_&]:font-medium">
                {bpMangaFacts(listing, t)}
              </p>
              {listing.synopsis && (
                <p className="line-clamp-5 text-[clamp(13px,1.8vh,21px)] leading-[1.5] text-ink-subtle [[data-bp-studio]_&]:line-clamp-4 [[data-bp-studio]_&]:text-[clamp(14.5px,2.05vh,22px)] [[data-bp-studio]_&]:text-ink-muted">
                  {listing.synopsis}
                </p>
              )}
              <div className="mt-auto pt-[clamp(6px,1vh,14px)]">
                <Buttons>
                  <button
                    type="button"
                    data-bp-focusable
                    data-bp-autofocus="true"
                    data-bp-restore-key="manga-title:read"
                    aria-disabled={!primary.press || undefined}
                    onClick={() => {
                      if (!primary.press) return;
                      SFX.click();
                      primary.press();
                    }}
                    className={`flex h-[clamp(48px,5.6vh,66px)] shrink-0 items-center gap-[clamp(7px,0.6vw,12px)] px-[clamp(20px,1.8vw,36px)] text-[clamp(14px,1.95vh,22px)] [[data-bp-studio]_&]:h-[clamp(44px,6.4vh,68px)] [[data-bp-studio]_&]:text-[clamp(15px,2.1vh,23px)] ${BP_ACTION_SOLID} ${BP_ACTION_RING}`}
                  >
                    <BookOpen size={19} strokeWidth={2.2} />
                    {primary.label}
                  </button>
                  <Choice
                    label={followedEntry ? t("Following") : t("Follow")}
                    icon={followedEntry ? <Check size={18} /> : <Heart size={18} />}
                    selected={!!followedEntry}
                    restoreKey="manga-title:follow"
                    onSelect={follow}
                  />
                  {anilist.isConnected && listing.id > 0 && (
                    <Choice
                      label={
                        statusLabel
                          ? t("AniList: {status}", { status: t(statusLabel) })
                          : t("Add to AniList")
                      }
                      icon={<ListPlus size={18} />}
                      restoreKey="manga-title:anilist"
                      onSelect={() => setPicking(true)}
                    />
                  )}
                  {places.length > 0 && chosen && (
                    <Choice
                      label={t("Start over")}
                      icon={<RotateCcw size={18} />}
                      restoreKey="manga-title:restart"
                      onSelect={() => {
                        for (const place of places) removeMangaProgressEntry(pid, place.id);
                        setReading({ index: 0, page: 0, total: 0 });
                      }}
                    />
                  )}
                </Buttons>
              </div>
              {notice && (
                <p role="status" className="text-[clamp(13px,1.8vh,21px)] text-ink-muted">
                  {notice}
                </p>
              )}
            </div>
          </header>

          {rows.length > 0 && (
            <section data-bp-rail-row="1" className="flex flex-col gap-[clamp(6px,0.9vh,13px)]">
              <h2 className={BP_ROW_TITLE}>{t("Sources")}</h2>
              <BpChipRow>
                {rows.map((row) => (
                  <BpChip
                    key={row.id}
                    label={`${row.name} · ${sourceStatus(row, state.language, t)}`}
                    selected={chosen?.id === row.id}
                    disabled={row.state.kind === "looking" || row.state.kind === "missing"}
                    restoreKey={`manga-title:source:${row.id}`}
                    onSelect={() =>
                      row.state.kind === "failed" ? state.recheck() : state.choose(row.id)
                    }
                  />
                ))}
              </BpChipRow>
            </section>
          )}

          {studio && !chosen && !state.settled && (state.any || !state.ready) && (
            <div aria-hidden className={CHAPTER_GRID} style={CHAPTER_COLUMNS}>
              {Array.from({ length: 9 }, (_, i) => (
                <BpsSkeleton key={i} className="h-[clamp(52px,6.6vh,78px)] w-full" />
              ))}
            </div>
          )}
          {chosen && (
            <section data-bp-rail-row="2" className="flex flex-col gap-[clamp(6px,0.9vh,13px)]">
              <h2 className={BP_ROW_TITLE}>{t("Chapters")}</h2>
              {chosen.chapters.length > 1 && (
                <BpChipRow>
                  <BpChip
                    label={newestFirst ? t("Newest first") : t("Oldest first")}
                    restoreKey="manga-title:order"
                    onSelect={() => setMangaReadingPrefs({ newestFirst: !newestFirst })}
                  />
                  <BpChip
                    label={t("Unread only")}
                    selected={unreadOnly}
                    restoreKey="manga-title:unread"
                    onSelect={() => setUnreadOnly((v) => !v)}
                  />
                  <BpChip
                    label={t("Mark chapters")}
                    icon={<CheckCheck size={18} />}
                    selected={marking}
                    restoreKey="manga-title:mark"
                    onSelect={() => setMarking((v) => !v)}
                  />
                </BpChipRow>
              )}
              {marking && (
                <p role="status" className="text-[clamp(13px,1.8vh,21px)] text-ink-muted">
                  {t("Pick a chapter to mark it read or unread.")}
                </p>
              )}
              {unreadOnly && chapters.length === 0 && (
                <p className="text-[clamp(13px,1.8vh,21px)] text-ink-muted">
                  {t("Every chapter here is read.")}
                </p>
              )}
              <div data-bp-grid className={CHAPTER_GRID} style={CHAPTER_COLUMNS}>
                {chapters.slice(0, shown).map(({ chapter, index }) => {
                  const { number, title } = chapterName(chapter);
                  const done = chapter.serverRead === true || read.has(chapter.id);
                  const here = places[0]?.chapterId === chapter.id && !places[0].completed;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      data-bp-focusable
                      data-bp-tile="wide"
                      data-bp-restore-key={`manga-chapter:${chapter.id}`}
                      onClick={() => {
                        SFX.click();
                        if (marking) {
                          setAsking({ chapter, index });
                          return;
                        }
                        setReading(
                          here && start?.index === index ? start : { index, page: 0, total: 0 },
                        );
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setAsking({ chapter, index });
                      }}
                      className="group flex min-h-[clamp(52px,6.6vh,78px)] items-center gap-3 rounded-[var(--bp-r-xs)] bg-[var(--bp-panel)] px-[clamp(13px,1.1vw,22px)] text-start"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span
                          className={`truncate text-[clamp(13px,1.85vh,21px)] font-semibold [[data-bp-studio]_&]:text-[clamp(14px,2vh,22px)] [[data-bp-studio]_&]:font-medium ${
                            done && !here
                              ? "text-ink-subtle group-data-[bp-focus=true]:text-ink"
                              : "text-ink"
                          }`}
                        >
                          {bpChapterLabel(chapter, t)}
                        </span>
                        {number && title && (
                          <span className="truncate text-[clamp(11px,1.5vh,17px)] [[data-bp-studio]_&]:text-[clamp(12.5px,1.75vh,19px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
                            {title}
                          </span>
                        )}
                      </span>
                      {here && places[0].page > 0 ? (
                        <span className="shrink-0 text-[clamp(11px,1.5vh,17px)] [[data-bp-studio]_&]:text-[clamp(12.5px,1.75vh,19px)] font-semibold text-[var(--bp-touch)] group-data-[bp-focus=true]:text-ink">
                          {t("Page {n}", { n: places[0].page })}
                        </span>
                      ) : (
                        done && <Check size={18} className="shrink-0 text-ink-subtle" />
                      )}
                    </button>
                  );
                })}
              </div>
              {shown < chapters.length && <div ref={sentinel} className="h-px w-full" />}
            </section>
          )}
        </div>
      </div>

      {picking &&
        root &&
        createPortal(
          <BpLibraryFilters
            title="AniList"
            groups={[
              {
                key: "status",
                heading: t("Your list"),
                options: MANGA_LIST_STATUSES.map((s) => ({ id: s.id, label: t(s.label) })),
                active: status ?? "",
                onPick: (id) => {
                  const next = id as MediaListStatus;
                  const before = status;
                  setStatus(next);
                  setMangaListStatus(listing.id, next).catch(() => {
                    setStatus(before);
                    setNotice(t("AniList didn't save that. Try again in a moment."));
                  });
                },
              },
            ]}
            onClose={() => setPicking(false)}
          />,
          root,
        )}
      {asking &&
        chosen &&
        root &&
        createPortal(
          <BpMangaChapterMenu
            title={bpChapterLabel(asking.chapter, t)}
            read={asking.chapter.serverRead === true || read.has(asking.chapter.id)}
            // The server has the last word on what was read there.
            canUnmark={read.has(asking.chapter.id) && !asking.chapter.serverRead}
            earlierUnread={chosen.chapters
              .slice(0, asking.index)
              .some((one) => !one.serverRead && !read.has(one.id))}
            onStart={() => {
              setAsking(null);
              setReading({ index: asking.index, page: 0, total: 0 });
            }}
            onMark={mark}
            onClose={() => setAsking(null)}
          />,
          root,
        )}
      {reading &&
        chosen &&
        root &&
        createPortal(
          <BpMangaReader
            listing={listing}
            source={chosen}
            start={reading}
            rows={rows}
            choiceFor={state.choiceFor}
            onSource={state.choose}
            describeSource={(row) => sourceStatus(row, state.language, t)}
            onClose={() => setReading(null)}
          />,
          root,
        )}
    </div>
  );
}
