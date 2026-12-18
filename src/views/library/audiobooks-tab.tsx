import { Check, ChevronLeft, LoaderCircle, Play } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CoverImg } from "@/components/cover-img";
import { Poster } from "@/components/poster";
import { VirtualGrid } from "@/components/virtual-grid";
import { useT } from "@/lib/i18n";
import {
  audiobookAuthor,
  audiobookTitle,
  episodeSeconds,
  openAudiobook,
} from "@/lib/own-servers/audiobook-playback";
import {
  makeAudiobookshelfClient,
  type AbsEpisode,
  type AbsItem,
  type AbsLibrary,
  type AbsProgress,
} from "@/lib/own-servers/audiobookshelf";
import { problemText, problemValues } from "@/lib/own-servers/connect";
import { problemOf } from "@/lib/own-servers/errors";
import { ownServers, subscribeOwnServers, type OwnServer } from "@/lib/own-servers/store";
import { useView } from "@/lib/view";
import { FilterBar } from "./shared";

const PAGE = 60;
const NO_COUNTS = { all: 0, movie: 0, series: 0 };

type Shelf = { server: OwnServer; library: AbsLibrary };
const shelfKey = (shelf: Shelf) => `${shelf.server.id}\n${shelf.library.id}`;
/** What was already read of a library, so coming back from a book does not start over. */
type Held = { items: AbsItem[]; total: number | null; next: number };
const progressKey = (itemId: string, episodeId?: string | null) => `${itemId}\n${episodeId ?? ""}`;

export function useAudiobookServers(): OwnServer[] {
  const [servers, setServers] = useState(() => ownServers("audiobookshelf"));
  useEffect(() => subscribeOwnServers(() => setServers(ownServers("audiobookshelf"))), []);
  return servers;
}

export function AudiobooksTab({ scrollRef }: { scrollRef: RefObject<HTMLElement | null> }) {
  const t = useT();
  const { topKind } = useView();
  const servers = useAudiobookServers();
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [activeKey, setActiveKey] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<AbsItem | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<Map<string, AbsProgress>>(new Map());

  const held = useRef(new Map<string, Held>());
  const place = useRef(0);

  const openItem = (item: AbsItem) => {
    place.current = scrollRef.current?.scrollTop ?? 0;
    setOpen(item);
  };
  const shownId = open?.id;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (shownId) {
      el.scrollTop = 0;
      return;
    }
    if (!place.current) return;
    // The grid needs a moment to know how tall it is.
    const frame = requestAnimationFrame(() => (el.scrollTop = place.current));
    return () => cancelAnimationFrame(frame);
  }, [shownId, scrollRef]);

  const explain = useCallback(
    (cause: unknown) =>
      t(
        problemText(problemOf(cause), "audiobookshelf", "saved"),
        problemValues(cause, "audiobookshelf"),
      ),
    [t],
  );

  useEffect(() => {
    let cancelled = false;
    setShelves(null);
    setError("");
    void Promise.allSettled(
      servers.map(async (server) =>
        (await makeAudiobookshelfClient(server).libraries()).map((library) => ({
          server,
          library,
        })),
      ),
    ).then((results) => {
      if (cancelled) return;
      const found = results.flatMap((result) =>
        result.status === "fulfilled" ? result.value : [],
      );
      const failed = results.findIndex((result) => result.status === "rejected");
      setShelves(found);
      if (failed >= 0)
        setError(
          `${servers[failed].name}: ${explain((results[failed] as PromiseRejectedResult).reason)}`,
        );
    });
    return () => {
      cancelled = true;
    };
  }, [servers, attempt, explain]);

  const shelf = shelves?.find((entry) => shelfKey(entry) === activeKey) ?? shelves?.[0];
  const server = shelf?.server;

  // Read again after the player closes, so the bars show where listening stopped.
  useEffect(() => {
    if (!server || topKind === "player") return;
    let cancelled = false;
    void makeAudiobookshelfClient(server)
      .progress()
      .then((entries) => {
        if (cancelled) return;
        setProgress(
          new Map(entries.map((entry) => [progressKey(entry.libraryItemId, entry.episodeId), entry])),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [server, topKind]);

  if (open && server)
    return (
      <ItemPage
        key={open.id}
        server={server}
        item={open}
        progress={progress}
        explain={explain}
        onBack={() => setOpen(null)}
      />
    );

  return (
    <section className="flex flex-col gap-6">
      <FilterBar
        type="all"
        setType={() => {}}
        query={query}
        setQuery={setQuery}
        counts={NO_COUNTS}
        hideTypePills
        trailing={
          shelves && shelves.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1 rounded-full bg-elevated/40 p-0.5 ring-1 ring-edge-soft/60">
              {shelves.map((entry) => {
                const active = entry === shelf;
                return (
                  <button
                    key={shelfKey(entry)}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveKey(shelfKey(entry))}
                    className={`h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${
                      active ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {servers.length > 1
                      ? `${entry.library.name} · ${entry.server.name}`
                      : entry.library.name}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      />
      {error && <Problem text={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {shelves === null && <Loading />}
      {shelves?.length === 0 && !error && (
        <p className="rounded-2xl bg-elevated/40 p-8 text-ink-muted">
          {t("There are no libraries on this server yet.")}
        </p>
      )}
      {shelf && (
        <Shelves
          key={`${shelfKey(shelf)}\n${attempt}`}
          held={held.current}
          shelf={shelf}
          query={query.trim()}
          progress={progress}
          scrollRef={scrollRef}
          explain={explain}
          onOpen={openItem}
        />
      )}
    </section>
  );
}

function Loading() {
  return (
    <div className="grid place-items-center py-16 text-ink-subtle">
      <LoaderCircle size={22} className="animate-spin motion-reduce:animate-none" />
    </div>
  );
}

function Problem({ text, onRetry }: { text: string; onRetry: () => void }) {
  const t = useT();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-elevated/40 p-5 text-[14px] text-ink-muted"
    >
      <span>{text}</span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-full bg-elevated px-4 py-2 text-[13px] font-medium text-ink"
      >
        {t("Try again")}
      </button>
    </div>
  );
}

function Shelves({
  held,
  shelf,
  query,
  progress,
  scrollRef,
  explain,
  onOpen,
}: {
  held: Map<string, Held>;
  shelf: Shelf;
  query: string;
  progress: Map<string, AbsProgress>;
  scrollRef: RefObject<HTMLElement | null>;
  explain: (cause: unknown) => string;
  onOpen: (item: AbsItem) => void;
}) {
  const t = useT();
  const client = useMemo(() => makeAudiobookshelfClient(shelf.server), [shelf.server]);
  const before = held.get(shelfKey(shelf));
  const [items, setItems] = useState<AbsItem[]>(before?.items ?? []);
  const [total, setTotal] = useState<number | null>(before?.total ?? null);
  const [found, setFound] = useState<AbsItem[] | null>(null);
  const [error, setError] = useState("");
  const loading = useRef(false);
  const next = useRef(before?.next ?? 0);
  const more = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    setError("");
    try {
      const page = await client.items(shelf.library.id, next.current, PAGE);
      next.current += 1;
      setItems((list) => {
        const known = new Set(list.map((item) => item.id));
        return [...list, ...page.results.filter((item) => !known.has(item.id))];
      });
      setTotal(page.results.length === 0 ? 0 : page.total);
    } catch (cause) {
      setError(explain(cause));
    } finally {
      loading.current = false;
    }
  }, [client, shelf.library.id, explain]);

  useEffect(() => {
    if (next.current === 0) void load();
  }, [load]);

  useEffect(() => {
    if (!query) {
      setFound(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      client.search(shelf.library.id, query).then(
        (hits) => {
          if (cancelled) return;
          setError("");
          setFound(hits);
        },
        (cause) => {
          if (!cancelled) setError(explain(cause));
        },
      );
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, client, shelf.library.id, explain]);

  useEffect(() => {
    if (total !== null) held.set(shelfKey(shelf), { items, total, next: next.current });
  }, [held, shelf, items, total]);

  const hasMore = !query && total !== null && next.current * PAGE < total;
  useEffect(() => {
    const el = more.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void load();
      },
      { root: scrollRef.current, rootMargin: "800px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, load, scrollRef, items.length]);

  const shown = query ? (found ?? []) : items;
  const waiting = !error && (query ? found === null : total === null);
  return (
    <>
      {error && <Problem text={error} onRetry={() => void load()} />}
      {waiting && <Loading />}
      {!waiting && !error && shown.length === 0 && (
        <p className="rounded-2xl bg-elevated/40 p-8 text-ink-muted">
          {query ? t("Nothing matches that search.") : t("This library is empty.")}
        </p>
      )}
      {shown.length > 0 && (
        <VirtualGrid
          items={shown}
          scrollRef={scrollRef}
          minColumnWidth={160}
          gapX={16}
          gapY={28}
          overscan={4}
          estimateRowHeight={222}
          getKey={(item) => item.id}
          renderItem={(item) => {
            const at = progress.get(progressKey(item.id));
            return (
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="group flex w-full min-w-0 flex-col gap-2.5 text-start"
              >
                <Poster src={client.cover(item)} seed={item.id} ratio="square">
                  {at && <ProgressBar progress={at} />}
                </Poster>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-[13.5px] font-medium text-ink">
                    {audiobookTitle(item)}
                  </span>
                  <span className="truncate text-[12px] text-ink-subtle">
                    {audiobookAuthor(item)}
                  </span>
                </span>
              </button>
            );
          }}
        />
      )}
      {hasMore && <div ref={more} className="h-px" />}
    </>
  );
}

function ProgressBar({ progress }: { progress: AbsProgress }) {
  const t = useT();
  if (progress.isFinished)
    return (
      <span
        aria-label={t("Finished")}
        className="absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-accent text-canvas"
      >
        <Check size={14} strokeWidth={3} />
      </span>
    );
  if (!(progress.progress > 0)) return null;
  return (
    <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-black/55">
      <span
        className="block h-full rounded-full bg-accent"
        style={{ width: `${Math.min(100, progress.progress * 100)}%` }}
      />
    </span>
  );
}

/** Descriptions from podcasts come with HTML in them. Only the words are shown. */
function plainText(value: string | null | undefined): string {
  if (!value) return "";
  if (!/[<&]/.test(value)) return value.trim();
  const spaced = value.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "$&\n");
  return (new DOMParser().parseFromString(spaced, "text/html").body.textContent ?? "").trim();
}

function ItemPage({
  server,
  item,
  progress,
  explain,
  onBack,
}: {
  server: OwnServer;
  item: AbsItem;
  progress: Map<string, AbsProgress>;
  explain: (cause: unknown) => string;
  onBack: () => void;
}) {
  const t = useT();
  const { openPlayer } = useView();
  const client = useMemo(() => makeAudiobookshelfClient(server), [server]);
  const [full, setFull] = useState<AbsItem | null>(null);
  const [error, setError] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const read = useCallback(() => {
    setError("");
    client.item(item.id).then(
      (value) => alive.current && setFull(value),
      (cause) => alive.current && setError(explain(cause)),
    );
  }, [client, item.id, explain]);
  useEffect(read, [read]);

  const play = async (episode?: AbsEpisode) => {
    if (opening) return;
    setOpening(episode?.id ?? item.id);
    setError("");
    try {
      const src = await openAudiobook(server, item, episode, client);
      if (alive.current) openPlayer(src);
    } catch (cause) {
      if (alive.current) setError(explain(cause));
    } finally {
      if (alive.current) setOpening(null);
    }
  };

  const shown = full ?? item;
  const meta = shown.media.metadata;
  const cover = client.cover(shown);
  const at = progress.get(progressKey(item.id));
  const started = !!at && !at.isFinished && at.currentTime > 0;
  const seconds = shown.media.duration ?? 0;
  const narrator = meta.narratorName || meta.narrators?.join(", ");
  const facts = [
    audiobookAuthor(shown),
    narrator && t("Read by {name}", { name: narrator }),
    meta.publishedYear,
    seconds > 0 && duration(seconds),
  ].filter(Boolean);
  const episodes = useMemo(
    () =>
      [...(full?.media.episodes ?? [])].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0)),
    [full],
  );

  return (
    <section className="flex flex-col gap-7">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 self-start rounded-full bg-elevated px-4 py-2 text-[13.5px] font-medium text-ink"
      >
        <ChevronLeft size={16} />
        {t("Back")}
      </button>
      <div className="flex flex-wrap items-start gap-7">
        {cover && (
          <CoverImg
            src={cover}
            alt=""
            className="w-56 shrink-0 rounded-xl object-contain shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7)]"
          />
        )}
        <div className="flex min-w-[280px] flex-1 flex-col gap-3">
          <h2 className="font-display text-[30px] font-medium leading-tight tracking-tight text-ink">
            {audiobookTitle(shown)}
          </h2>
          {meta.subtitle && <p className="text-[16px] text-ink-muted">{meta.subtitle}</p>}
          <p className="text-[13.5px] text-ink-subtle">{facts.join(" · ")}</p>
          {item.mediaType === "book" && (
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                disabled={opening !== null || shown.isMissing}
                onClick={() => void play()}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-semibold text-canvas disabled:opacity-60"
              >
                {opening ? (
                  <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <Play size={16} fill="currentColor" />
                )}
                {started ? t("Continue") : t("Play")}
              </button>
              {at && (started || at.isFinished) && (
                <span className="text-[13px] text-ink-subtle">
                  {at.isFinished
                    ? t("Finished")
                    : t("{time} left", { time: duration(at.duration - at.currentTime) })}
                </span>
              )}
            </div>
          )}
          {error && (
            <Problem text={error} onRetry={full ? () => setError("") : read} />
          )}
          {meta.description && (
            <p className="max-w-[75ch] whitespace-pre-line text-[14.5px] leading-relaxed text-ink-muted">
              {plainText(meta.description)}
            </p>
          )}
        </div>
      </div>
      {item.mediaType === "podcast" && (
        <div className="flex flex-col gap-2">
          {!full && !error && <Loading />}
          {full && episodes.length === 0 && (
            <p className="rounded-2xl bg-elevated/40 p-8 text-ink-muted">
              {t("No episodes are saved on the server yet.")}
            </p>
          )}
          {episodes.map((episode) => {
            const heard = progress.get(progressKey(item.id, episode.id));
            const length = episodeSeconds(episode);
            return (
              <button
                key={episode.id}
                type="button"
                disabled={opening !== null}
                onClick={() => void play(episode)}
                className="flex items-center gap-4 rounded-xl bg-elevated/40 px-4 py-3 text-start transition-colors hover:bg-elevated"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-raised text-ink">
                  {opening === episode.id ? (
                    <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" />
                  ) : heard?.isFinished ? (
                    <Check size={16} />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14.5px] font-medium text-ink">
                    {episode.title}
                  </span>
                  <span className="text-[12.5px] text-ink-subtle">
                    {[
                      episode.publishedAt && new Date(episode.publishedAt).toLocaleDateString(),
                      length > 0 && duration(length),
                      heard &&
                        !heard.isFinished &&
                        heard.currentTime > 0 &&
                        t("{time} left", { time: duration(heard.duration - heard.currentTime) }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function duration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
