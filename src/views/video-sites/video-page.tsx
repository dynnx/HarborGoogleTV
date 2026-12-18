import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SiteAbilities,
  SiteComment,
  SiteDetails,
  SiteItem,
  SitePage,
} from "@/lib/addon-formats/grayjay";
import { Dropdown } from "@/components/dropdown";
import { Play } from "@/components/icons/play-filled";
import { Spinner } from "@/components/spinner";
import { useT, useUiLanguage } from "@/lib/i18n";
import { sitePlayerSrc } from "@/lib/video-sites/play";
import { askSite } from "@/lib/video-sites/runtime";
import { siteChoices, whyNotPlayable } from "@/lib/video-sites/streams";
import { useView } from "@/lib/view";
import { openUrl } from "@/lib/window";
import { clock, shortNumber, sinceText, viewsText, whyNotText } from "./copy";
import type { SitePageRef } from "./pages";
import { ListEnd, SiteFeed, SiteProblemNote } from "./site-feed";
import { useSiteList } from "./use-site-list";
import { PersonIcon, pictureFor } from "./video-card";

/** Video addresses run out. Past this the site is asked again before playing. */
const FRESH_MS = 5 * 60_000;

const PILL =
  "inline-flex h-10 items-center gap-2 rounded-full border border-edge-soft bg-elevated/40 px-4 text-[13px] font-medium text-ink transition-colors hover:bg-elevated/70";

export function VideoPage({
  site,
  url,
  name,
  abilities,
  onOpen,
}: {
  site: { id: string; name: string };
  url: string;
  name: string;
  abilities: SiteAbilities | null;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const lang = useUiLanguage();
  const { openPlayer } = useView();
  const [details, setDetails] = useState<SiteDetails | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [playError, setPlayError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [quality, setQuality] = useState("");
  const [opening, setOpening] = useState(false);
  const [wholeText, setWholeText] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const loadedAt = useRef(0);
  const playing = useRef<AbortController | null>(null);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const got = await askSite<SiteDetails>(site.id, "details", { url }, signal);
      signal.throwIfAborted();
      loadedAt.current = Date.now();
      setDetails(got);
      return got;
    },
    [site.id, url],
  );

  useEffect(() => {
    const control = new AbortController();
    setDetails(null);
    setError(null);
    load(control.signal).catch((problem) => {
      if (!control.signal.aborted) setError(problem);
    });
    return () => {
      control.abort();
      playing.current?.abort();
    };
  }, [load, attempt]);

  const play = async () => {
    if (!details || opening) return;
    const control = new AbortController();
    playing.current = control;
    setOpening(true);
    setPlayError(null);
    try {
      const now =
        Date.now() - loadedAt.current > FRESH_MS ? await load(control.signal) : details;
      const choices = siteChoices(now);
      const choice = choices.find((c) => c.label === quality) ?? choices[0];
      if (choice) {
        const src = await sitePlayerSrc(site, now, choice, control.signal);
        if (!control.signal.aborted) openPlayer(src);
      }
    } catch (problem) {
      if (!control.signal.aborted) setPlayError(problem);
    }
    if (!control.signal.aborted) setOpening(false);
  };

  const related = useCallback(
    (signal: AbortSignal) => askSite<SitePage<SiteItem>>(site.id, "related", { url }, signal),
    [site.id, url],
  );

  if (error) return <SiteProblemNote error={error} onRetry={() => setAttempt((n) => n + 1)} />;

  const choices = details ? siteChoices(details) : [];
  const picture = details ? pictureFor(details.pictures, 720) : "";
  const author = details?.author;
  const facts = details
    ? [
        details.views !== null && details.views > 0
          ? viewsText(t, details.views, lang)
          : "",
        details.date !== null ? sinceText(details.date, lang) : "",
        details.duration ? clock(details.duration) : "",
        details.rating?.likes ? t("{count} likes", { count: shortNumber(details.rating.likes, lang) }) : "",
      ].filter(Boolean)
    : [];
  const address = details?.shareUrl || details?.url || "";

  return (
    <div className="flex flex-col gap-12">
      <div className="grid gap-9 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <button
          type="button"
          onClick={() => void play()}
          disabled={!choices.length || opening}
          aria-label={t("Play")}
          className="group relative block aspect-video w-full overflow-hidden rounded-2xl bg-elevated/50 ring-1 ring-edge-soft"
        >
          {picture && (
            <img
              src={picture}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          {details?.live && (
            <b className="absolute bottom-3 start-3 rounded-md bg-danger px-2 py-0.5 text-[12px] font-bold text-white">
              {t("Live")}
            </b>
          )}
          {(choices.length > 0 || !details) && (
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-105">
                {!details || opening ? <Spinner size={26} /> : <Play size={26} />}
              </span>
            </span>
          )}
        </button>

        <div className="flex min-w-0 flex-col gap-5">
          <h1 className="font-display text-[28px] font-medium leading-tight tracking-tight text-ink" dir="auto">
            {details?.name || name}
          </h1>
          {author?.name && (
            <button
              type="button"
              disabled={!author.url}
              onClick={() => onOpen({ kind: "channel", url: author.url, name: author.name })}
              className="flex items-center gap-3 self-start rounded-full pe-4 text-start transition-colors enabled:hover:bg-elevated/50"
            >
              <PersonIcon url={author.icon} size={40} />
              <span className="flex flex-col">
                <strong className="text-[14px] font-semibold text-ink">{author.name}</strong>
                {author.subscribers !== null && author.subscribers > 0 && (
                  <small className="text-[12px] text-ink-subtle">
                    {t("{count} followers", { count: shortNumber(author.subscribers, lang) })}
                  </small>
                )}
              </span>
            </button>
          )}
          {facts.length > 0 && <p className="text-[13px] text-ink-subtle">{facts.join(" · ")}</p>}
          {details && (
            <div className="flex flex-wrap items-center gap-3">
              {choices.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => void play()}
                    disabled={opening}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-canvas transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    <Play size={15} />
                    {details.live ? t("Watch live") : t("Play")}
                  </button>
                  {choices.length > 1 && (
                    <Dropdown
                      ariaLabel={t("Quality")}
                      value={choices.some((c) => c.label === quality) ? quality : choices[0].label}
                      options={choices.map((c) => ({
                        value: c.label,
                        label: c.label === "Auto" ? t("Auto") : c.label,
                      }))}
                      onChange={setQuality}
                    />
                  )}
                </>
              ) : (
                <p className="text-[14px] text-ink-muted">{whyNotText(t, whyNotPlayable(details))}</p>
              )}
              {/^https?:\/\//i.test(address) && (
                <button type="button" className={PILL} onClick={() => openUrl(address)}>
                  {t("Open in browser")}
                </button>
              )}
            </div>
          )}
          {playError !== null && <SiteProblemNote error={playError} />}
          {details?.description && (
            <div className="flex flex-col items-start gap-2">
              <p
                dir="auto"
                className={`whitespace-pre-line break-words text-[13.5px] leading-[20px] text-ink-muted ${
                  wholeText ? "" : "line-clamp-6"
                }`}
              >
                {details.description}
              </p>
              {details.description.length > 360 && (
                <button
                  type="button"
                  onClick={() => setWholeText((v) => !v)}
                  className="text-[13px] font-medium text-ink-subtle transition-colors hover:text-ink"
                >
                  {wholeText ? t("Show less") : t("Show more")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {details && abilities?.comments && (
        <section className="flex flex-col items-start gap-5">
          {showComments ? (
            <Comments siteId={site.id} url={url} />
          ) : (
            <button type="button" className={PILL} onClick={() => setShowComments(true)}>
              {t("Show comments")}
            </button>
          )}
        </section>
      )}

      {details && abilities?.related && (
        <section className="flex flex-col gap-5">
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">{t("More like this")}</h2>
          <SiteFeed
            siteId={site.id}
            first={related}
            empty={t("Nothing here yet.")}
            onOpen={onOpen}
          />
        </section>
      )}
    </div>
  );
}

function Comments({ siteId, url }: { siteId: string; url: string }) {
  const t = useT();
  const lang = useUiLanguage();
  const first = useCallback(
    (signal: AbortSignal) => askSite<SitePage<SiteComment>>(siteId, "comments", { url }, signal),
    [siteId, url],
  );
  const list = useSiteList(siteId, first);
  // Comments sit above the related videos, so they only grow when asked to.
  return (
    <>
      <h2 className="text-[17px] font-semibold tracking-tight text-ink">{t("Comments")}</h2>
      {list.starting && <Spinner size={22} className="text-ink-subtle" />}
      <div className="flex max-h-[520px] w-full max-w-[90ch] flex-col gap-5 overflow-y-auto">
        {list.items.map((c, i) => (
          <div key={i} className="flex gap-3">
            <PersonIcon url={c.author?.icon ?? ""} size={34} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[12.5px] text-ink-subtle">
                <strong className="font-semibold text-ink">{c.author?.name}</strong>
                {c.date !== null && ` · ${sinceText(c.date, lang)}`}
                {c.rating?.likes
                  ? ` · ${t("{count} likes", { count: shortNumber(c.rating.likes, lang) })}`
                  : ""}
              </p>
              <p dir="auto" className="whitespace-pre-line break-words text-[13.5px] text-ink-muted">
                {c.message}
              </p>
            </div>
          </div>
        ))}
        {!list.starting && <ListEnd list={list} empty={t("No comments.")} />}
      </div>
    </>
  );
}
