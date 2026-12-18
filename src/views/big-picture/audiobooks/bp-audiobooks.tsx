import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Headphones, Play, Search } from "lucide-react";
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
import {
  ownServers,
  removeOwnServer,
  shownAddress,
  subscribeOwnServers,
  type OwnServer,
} from "@/lib/own-servers/store";
import { useProfiles } from "@/lib/profiles";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { useView } from "@/lib/view";
import { BpAddonActions } from "../addons/bp-addon-dialogs";
import { BpActionRow } from "../bp-action-row";
import { BpArt } from "../bp-art-img";
import { BpConfirm } from "../bp-confirm";
import { BpGrid } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import {
  BP_STUDIO_GAP,
  BpCoversLoading,
  BpField,
  BpRoom,
  BpRowsLoading,
  bpRootElement,
  BpTextRow,
  HEADING,
  NOTE,
} from "../extensions/bp-room";
import { BpServerForm } from "../extensions/bp-server-form";
import {
  BpsButton,
  BpsButtonRow,
  BpsEmptyState,
  BpsProgress,
  bpsFocus,
  useBpStudio,
} from "../studio";

const PAGE = 60;
const AHEAD = 12;
const EPISODES = 30;
const COLUMNS = "repeat(auto-fill, minmax(clamp(150px, 12.5vw, 250px), 1fr))";

type Shelf = { server: OwnServer; library: AbsLibrary };
type Progress = Map<string, AbsProgress>;
type Explain = (cause: unknown) => string;

const shelfKey = (shelf: Shelf) => `${shelf.server.id}\n${shelf.library.id}`;
const progressKey = (itemId: string, episodeId?: string | null) => `${itemId}\n${episodeId ?? ""}`;

function lengthText(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** Descriptions from podcasts come with HTML in them. Only the words are shown. */
function plainText(value: string | null | undefined): string {
  if (!value) return "";
  if (!/[<&]/.test(value)) return value.trim();
  const spaced = value.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "$&\n");
  return (new DOMParser().parseFromString(spaced, "text/html").body.textContent ?? "").trim();
}

function useServers(): OwnServer[] {
  const [servers, setServers] = useState(() => ownServers("audiobookshelf"));
  useEffect(() => subscribeOwnServers(() => setServers(ownServers("audiobookshelf"))), []);
  return servers;
}

export function BpAudiobooks() {
  const { activeProfile } = useProfiles();
  const t = useBpT();
  const studio = useBpStudio();
  const servers = useServers();
  const [adding, setAdding] = useState(false);
  const text = useRef(t);
  text.current = t;
  const explain = useCallback<Explain>(
    (cause) =>
      text.current(
        problemText(problemOf(cause), "audiobookshelf", "saved"),
        problemValues(cause, "audiobookshelf"),
      ),
    [],
  );

  if (activeProfile?.kid) return null;
  if (servers.length) return <Shelves servers={servers} explain={explain} />;
  return (
    <>
      <BpRoom
        title={t("Audiobooks")}
        note={t(
          "Listen to the books and podcasts on your own Audiobookshelf server. They stay on the server, and so does the place where you stopped.",
        )}
        hidden={adding}
      >
        {studio ? (
          <BpsEmptyState
            icon={<Headphones size={28} strokeWidth={1.8} />}
            title={t("Connect Audiobookshelf")}
            description={t(
              "You need the address of your server and the name and password you use there.",
            )}
            action={
              <BpsButton
                tone="primary"
                autofocus
                restoreKey="abs:connect"
                onSelect={() => setAdding(true)}
              >
                {t("Connect")}
              </BpsButton>
            }
          />
        ) : (
          <BpActionRow
            index={0}
            restoreKey="abs:connect"
            name={t("Connect Audiobookshelf")}
            note={t("You need the address of your server and the name and password you use there.")}
            action={t("Connect")}
            onPress={() => setAdding(true)}
          />
        )}
      </BpRoom>
      {adding && (
        <BpServerForm
          kind="audiobookshelf"
          returnKey="abs:connect"
          onSaved={() => true}
          onBack={() => setAdding(false)}
        />
      )}
    </>
  );
}

function Shelves({ servers, explain }: { servers: OwnServer[]; explain: Explain }) {
  const t = useBpT();
  const studio = useBpStudio();
  const { topKind } = useView();
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [activeKey, setActiveKey] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<AbsItem | null>(null);
  const [managing, setManaging] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<Progress>(new Map());

  useEffect(() => {
    let gone = false;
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
      if (gone) return;
      setShelves(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
      const failed = results.findIndex((r) => r.status === "rejected");
      if (failed >= 0)
        setError(
          `${servers[failed].name}: ${explain((results[failed] as PromiseRejectedResult).reason)}`,
        );
    });
    return () => {
      gone = true;
    };
  }, [servers, attempt, explain]);

  const shelf = shelves?.find((entry) => shelfKey(entry) === activeKey) ?? shelves?.[0];
  const server = shelf?.server;

  // Read again after the player closes, so the bars show where listening stopped.
  useEffect(() => {
    if (!server || topKind === "player") return;
    let gone = false;
    makeAudiobookshelfClient(server)
      .progress()
      .then(
        (entries) => {
          if (!gone)
            setProgress(
              new Map(entries.map((e) => [progressKey(e.libraryItemId, e.episodeId), e])),
            );
        },
        () => undefined,
      );
    return () => {
      gone = true;
    };
  }, [server, topKind]);

  let rows = 0;
  return (
    <>
      <BpRoom
        title={t("Audiobooks")}
        status={
          studio
            ? shelves?.length
              ? error
              : null
            : error ||
              (shelves === null
                ? t("Loading…")
                : shelves.length
                  ? null
                  : t("There are no libraries on this server yet."))
        }
        hidden={!!open || managing}
      >
        <div data-bp-rail-row={rows++}>
          <BpChipRow>
            <BpChip
              label={t("Servers")}
              autofocus
              restoreKey="abs:servers"
              onSelect={() => setManaging(true)}
            />
            {error && !(studio && !shelves?.length) && (
              <BpChip
                label={t("Try again")}
                restoreKey="abs:again"
                onSelect={() => setAttempt((n) => n + 1)}
              />
            )}
            {shelves && shelves.length > 0 && <BpChipDivider />}
            {shelves?.map((entry) => (
              <BpChip
                key={shelfKey(entry)}
                label={
                  servers.length > 1
                    ? `${entry.library.name} · ${entry.server.name}`
                    : entry.library.name
                }
                selected={entry === shelf}
                restoreKey={`abs-shelf:${shelfKey(entry)}`}
                onSelect={() => {
                  setActiveKey(shelfKey(entry));
                  setQuery("");
                }}
              />
            ))}
          </BpChipRow>
        </div>
        {studio && shelves === null && <BpCoversLoading columns={COLUMNS} square />}
        {studio && shelves?.length === 0 && (
          <BpsEmptyState
            icon={<Headphones size={28} strokeWidth={1.8} />}
            title={error || t("There are no libraries on this server yet.")}
            action={
              <BpsButton
                tone="primary"
                restoreKey="abs:again"
                onSelect={() => setAttempt((n) => n + 1)}
              >
                {t("Try again")}
              </BpsButton>
            }
          />
        )}
        {shelf && (
          <BpField
            index={rows++}
            label={t("Search {name}", { name: shelf.library.name })}
            value={query}
            placeholder={t("Title or author")}
            onChange={setQuery}
          />
        )}
        {shelf && (
          <Books
            key={shelfKey(shelf)}
            shelf={shelf}
            query={query.trim()}
            progress={progress}
            explain={explain}
            onOpen={setOpen}
          />
        )}
      </BpRoom>
      {open && server && (
        <ItemPage
          key={open.id}
          server={server}
          item={open}
          progress={progress}
          explain={explain}
          onBack={() => setOpen(null)}
        />
      )}
      {managing && <Servers servers={servers} onBack={() => setManaging(false)} />}
    </>
  );
}

function Books({
  shelf,
  query,
  progress,
  explain,
  onOpen,
}: {
  shelf: Shelf;
  query: string;
  progress: Progress;
  explain: Explain;
  onOpen: (item: AbsItem) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const client = useMemo(() => makeAudiobookshelfClient(shelf.server), [shelf.server]);
  const [items, setItems] = useState<AbsItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [found, setFound] = useState<AbsItem[] | null>(null);
  const [error, setError] = useState("");
  const loading = useRef(false);
  const next = useRef(0);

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
    setFound(null);
    if (!query) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      client.search(shelf.library.id, query).then(
        (hits) => {
          if (gone) return;
          setError("");
          setFound(hits);
        },
        (cause) => {
          if (!gone) setError(explain(cause));
        },
      );
    }, 400);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [query, client, shelf.library.id, explain]);

  const hasMore = !query && total !== null && next.current * PAGE < total;
  const shown = query ? (found ?? []) : items;
  const waiting = !error && (query ? found === null : total === null);
  return (
    <>
      {shown.length > 0 && (
        <BpGrid columns={COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
          {shown.map((item, i) => (
            <BookTile
              key={item.id}
              item={item}
              cover={client.cover(item)}
              progress={progress.get(progressKey(item.id))}
              onFocus={() => {
                if (hasMore && i >= shown.length - AHEAD) void load();
              }}
              onOpen={onOpen}
            />
          ))}
        </BpGrid>
      )}
      {studio && !shown.length ? (
        waiting ? (
          <BpCoversLoading columns={COLUMNS} square />
        ) : error ? (
          <BpsEmptyState
            icon={<Headphones size={28} strokeWidth={1.8} />}
            title={error}
            action={
              <BpsButton tone="primary" restoreKey="abs-books:again" onSelect={() => void load()}>
                {t("Try again")}
              </BpsButton>
            }
          />
        ) : (
          <BpsEmptyState
            icon={
              query ? (
                <Search size={28} strokeWidth={1.8} />
              ) : (
                <Headphones size={28} strokeWidth={1.8} />
              )
            }
            title={query ? t("Nothing matches that search.") : t("This library is empty.")}
          />
        )
      ) : error ? (
        <BpActionRow
          index={-1}
          restoreKey="abs-books:again"
          name={error}
          note=""
          action={t("Try again")}
          onPress={() => void load()}
        />
      ) : (
        <p role="status" className={NOTE}>
          {waiting
            ? t("Loading…")
            : shown.length
              ? ""
              : query
                ? t("Nothing matches that search.")
                : t("This library is empty.")}
        </p>
      )}
    </>
  );
}

function Cover({ src }: { src: string | undefined }) {
  const shown = useProxiedImageSrc(src);
  return (
    <span className="relative grid aspect-square w-full shrink-0 place-items-center overflow-hidden bg-[var(--bp-panel-2)] text-ink-subtle">
      <Headphones size={40} strokeWidth={1.6} />
      {shown && <BpArt src={shown} className="object-cover" />}
    </span>
  );
}

function BookTile({
  item,
  cover,
  progress,
  onFocus,
  onOpen,
}: {
  item: AbsItem;
  cover: string | undefined;
  progress?: AbsProgress;
  onFocus: () => void;
  onOpen: (item: AbsItem) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  if (studio)
    return (
      <div className="flex w-full min-w-0 flex-col">
        <button
          {...bpsFocus({ onSelect: () => onOpen(item), restoreKey: `abs:${item.id}` })}
          data-bp-tile="poster"
          aria-label={audiobookTitle(item)}
          onFocus={onFocus}
          className="relative w-full overflow-hidden"
        >
          <Cover src={cover} />
          {progress?.isFinished ? (
            <span
              aria-label={t("Finished")}
              className="absolute end-[8px] top-[8px] grid h-[26px] w-[26px] place-items-center rounded-full bg-black/70 text-white"
            >
              <Check size={16} strokeWidth={2.6} />
            </span>
          ) : progress && progress.progress > 0 ? (
            <BpsProgress value={progress.progress} className="absolute inset-x-0 bottom-0" />
          ) : null}
        </button>
        <div className="mt-[clamp(9px,1.3vh,14px)] min-w-0 text-start leading-[1.35]">
          <div
            dir="auto"
            className="truncate text-[clamp(13.5px,1.95vh,21px)] font-medium text-ink"
          >
            {audiobookTitle(item)}
          </div>
          <div dir="auto" className="truncate text-[clamp(12.5px,1.75vh,19px)] text-ink-muted">
            {audiobookAuthor(item)}
          </div>
        </div>
      </div>
    );
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-restore-key={`abs:${item.id}`}
      onFocus={onFocus}
      onClick={() => {
        SFX.click();
        onOpen(item);
      }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] text-start"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 320px" }}
    >
      <span className="relative block w-full">
        <Cover src={cover} />
        {progress?.isFinished ? (
          <span
            aria-label={t("Finished")}
            className="absolute end-[8px] top-[8px] grid h-[28px] w-[28px] place-items-center rounded-full bg-[var(--bp-touch)] text-black"
          >
            <Check size={17} strokeWidth={3} />
          </span>
        ) : progress && progress.progress > 0 ? (
          <span className="absolute inset-x-0 bottom-0 block h-[5px] bg-black/60">
            <span
              className="block h-full bg-[var(--bp-touch)]"
              style={{ width: `${Math.min(100, progress.progress * 100)}%` }}
            />
          </span>
        ) : null}
      </span>
      <span className="flex flex-col gap-[2px] px-[clamp(10px,0.8vw,16px)] py-[clamp(7px,1vh,12px)]">
        <span dir="auto" className="truncate text-[clamp(13px,1.8vh,21px)] font-semibold text-ink">
          {audiobookTitle(item)}
        </span>
        <span
          dir="auto"
          className="min-h-[1.4em] truncate text-[clamp(11.5px,1.5vh,17px)] text-ink-subtle group-data-[bp-focus=true]:text-ink"
        >
          {audiobookAuthor(item)}
        </span>
      </span>
    </button>
  );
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
  progress: Progress;
  explain: Explain;
  onBack: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const { openPlayer } = useView();
  const client = useMemo(() => makeAudiobookshelfClient(server), [server]);
  const [full, setFull] = useState<AbsItem | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [opening, setOpening] = useState(false);
  const [room, setRoom] = useState(EPISODES);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    let gone = false;
    setError("");
    client.item(item.id).then(
      (got) => !gone && setFull(got),
      (cause) => !gone && setError(explain(cause)),
    );
    return () => {
      gone = true;
    };
  }, [client, item.id, attempt, explain]);

  const play = async (episode?: AbsEpisode) => {
    if (opening) return;
    if (!full) {
      if (error) setAttempt((n) => n + 1);
      return;
    }
    setOpening(true);
    setError("");
    try {
      const src = await openAudiobook(server, full, episode, client);
      if (alive.current) openPlayer(src);
    } catch (cause) {
      if (alive.current) setError(explain(cause));
    }
    if (alive.current) setOpening(false);
  };

  const shown = full ?? item;
  const podcast = shown.mediaType === "podcast";
  const about = shown.media.metadata;
  const at = progress.get(progressKey(item.id));
  const narrator = about.narratorName || about.narrators?.join(", ");
  const episodes = useMemo(
    () =>
      [...(full?.media.episodes ?? [])].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0)),
    [full],
  );
  const left = (entry: AbsProgress | undefined, seconds: number): string =>
    entry?.isFinished
      ? t("Finished")
      : entry && entry.currentTime > 0
        ? t("{time} left", { time: lengthText(Math.max(0, seconds - entry.currentTime)) })
        : seconds > 0
          ? lengthText(seconds)
          : "";
  const description = plainText(about.description);
  const playLabel = error
    ? t("Try again")
    : podcast
      ? t("Play the newest episode")
      : at && at.currentTime > 0 && !at.isFinished
        ? t("Continue")
        : t("Play");
  const pressPlay = () => {
    if (!podcast || !full) void play();
    else if (episodes.length) void play(episodes[0]);
  };

  let rows = 0;
  return (
    <BpRoom
      title={audiobookTitle(shown)}
      note={[
        audiobookAuthor(shown),
        narrator && t("Read by {name}", { name: narrator }),
        about.publishedYear,
        !podcast && left(at, shown.media.duration ?? 0),
      ]
        .filter(Boolean)
        .join(" · ")}
      status={
        error ||
        ((!full && !(studio && shown.mediaType === "podcast")) || opening ? t("Loading…") : null)
      }
      returnKey={`abs:${item.id}`}
      onBack={onBack}
    >
      <div className="flex items-start gap-[clamp(18px,2vw,40px)]">
        <div className="w-[clamp(150px,17vw,340px)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)]">
          <Cover src={client.cover(shown)} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-[clamp(8px,1.1vh,15px)]">
          <div data-bp-rail-row={rows++}>
            {studio ? (
              <BpsButtonRow className="mb-[clamp(6px,1vh,12px)]">
                <BpsButton
                  tone="primary"
                  icon={error ? undefined : <Play size={20} fill="currentColor" />}
                  autofocus
                  restoreKey="abs-item:play"
                  onSelect={pressPlay}
                >
                  {playLabel}
                </BpsButton>
              </BpsButtonRow>
            ) : (
              <BpChipRow>
                <BpChip
                  label={playLabel}
                  selected
                  autofocus
                  restoreKey="abs-item:play"
                  onSelect={pressPlay}
                />
              </BpChipRow>
            )}
          </div>
          {description && (
            <BpTextRow index={rows++} restoreKey="abs-item:about" clamp="line-clamp-[12]">
              {description}
            </BpTextRow>
          )}
          {podcast && <h2 className={HEADING}>{t("Episodes")}</h2>}
          {studio && podcast && !full && !error && <BpRowsLoading />}
          {podcast && full && !episodes.length && (
            <p className={NOTE}>{t("No episodes are saved on the server yet.")}</p>
          )}
          {podcast &&
            episodes.slice(0, room).map((episode) => {
              const entry = progress.get(progressKey(item.id, episode.id));
              return (
                <BpActionRow
                  index={rows++}
                  key={episode.id}
                  restoreKey={`abs-episode:${episode.id}`}
                  name={episode.title || "?"}
                  note={[
                    episode.publishedAt ? new Date(episode.publishedAt).toLocaleDateString() : "",
                    left(entry, episodeSeconds(episode)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  action={
                    entry && entry.currentTime > 0 && !entry.isFinished ? t("Continue") : t("Play")
                  }
                  onPress={() => void play(episode)}
                />
              );
            })}
          {episodes.length > room && (
            <BpActionRow
              index={rows++}
              restoreKey="abs-item:more"
              name={t("Show more")}
              note={t("{count} more", { count: episodes.length - room })}
              action=""
              onPress={() => setRoom((n) => n + EPISODES)}
            />
          )}
        </div>
      </div>
    </BpRoom>
  );
}

function Servers({ servers, onBack }: { servers: OwnServer[]; onBack: () => void }) {
  const t = useBpT();
  const [acting, setActing] = useState<OwnServer | null>(null);
  const [form, setForm] = useState<{ edit?: OwnServer } | null>(null);
  const [removing, setRemoving] = useState<OwnServer | null>(null);
  const root = bpRootElement();
  return (
    <>
      <BpRoom
        title={t("Audiobook servers")}
        note={t("Where you stopped listening is kept on your server.")}
        hidden={!!form}
        returnKey="abs:servers"
        onBack={onBack}
      >
        {servers.map((server, i) => (
          <BpActionRow
            index={i}
            key={server.id}
            restoreKey={`abs-server:${server.id}`}
            name={server.name}
            note={shownAddress(server.baseUrl)}
            action={t("Manage")}
            onPress={() => setActing(server)}
          />
        ))}
        <BpActionRow
          index={servers.length}
          restoreKey="abs-server:add"
          name={t("Add another Audiobookshelf server")}
          note=""
          action={t("Connect")}
          onPress={() => setForm({})}
        />
      </BpRoom>
      {form && (
        <BpServerForm
          kind="audiobookshelf"
          edit={form.edit}
          returnKey={form.edit ? `abs-server:${form.edit.id}` : "abs-server:add"}
          onSaved={() => true}
          onBack={() => setForm(null)}
        />
      )}
      {acting &&
        root &&
        createPortal(
          <BpAddonActions
            title={acting.name}
            note={shownAddress(acting.baseUrl)}
            actions={[
              { key: "edit", label: t("Edit"), run: () => setForm({ edit: acting }) },
              { key: "remove", label: t("Remove"), run: () => setRemoving(acting) },
            ]}
            onClose={() => setActing(null)}
          />,
          root,
        )}
      {removing &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Remove {name}?", { name: removing.name })}
            body={t("Your books and where you stopped stay on the server.")}
            cancelLabel={t("Keep it")}
            confirmLabel={t("Remove")}
            onCancel={() => setRemoving(null)}
            onConfirm={() => {
              removeOwnServer(removing.id);
              setRemoving(null);
            }}
          />,
          root,
        )}
    </>
  );
}
