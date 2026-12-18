import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SiteAbilities,
  SiteChannel,
  SiteDetails,
  SiteItem,
  SitePage,
  SiteVideo,
} from "@/lib/addon-formats/grayjay";
import { Play } from "lucide-react";
import { useUiLanguage } from "@/lib/i18n";
import { playsUhd } from "@/lib/player/exo-video";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { sitePlayerSrc } from "@/lib/video-sites/play";
import { askSite } from "@/lib/video-sites/runtime";
import { siteChoices, whyNotPlayable } from "@/lib/video-sites/streams";
import type { InstalledSite } from "@/lib/video-sites/store";
import { useView } from "@/lib/view";
import {
  clock,
  optionText,
  shortNumber,
  siteErrorText,
  sinceText,
  viewsText,
  whyNotText,
} from "@/views/video-sites/copy";
import type { SitePageRef } from "@/views/video-sites/pages";
import { useSiteList } from "@/views/video-sites/use-site-list";
import { pictureFor } from "@/views/video-sites/video-card";
import { BpArt } from "../bp-art-img";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import { BpRoom, BpTextRow, HEADING } from "../extensions/bp-room";
import { BpsButton, useBpStudio } from "../studio";
import { BpSiteFeed } from "./bp-site-feed";

/** Video addresses run out. Past this the site is asked again before playing. */
const FRESH_MS = 5 * 60_000;
const PREFERRED_KINDS = ["MIXED", "VIDEOS"];

type PageProps = {
  site: InstalledSite;
  abilities: SiteAbilities | null;
  hidden: boolean;
  returnKey?: string;
  onOpen: (page: SitePageRef) => void;
  onBack: () => void;
};

type Choice = ReturnType<typeof siteChoices>[number];

/** This TV may have no way to draw 4K, so it is only offered when it can or nothing else is there. */
function tvChoices(details: SiteDetails): Choice[] {
  const all = siteChoices(details);
  if (playsUhd()) return all;
  const fit = all.filter((choice) => (choice.stream.height ?? 0) <= 1080);
  return fit.length ? fit : all;
}

export function BpSiteSearchPage({
  site,
  query,
  abilities,
  hidden,
  returnKey,
  onOpen,
  onBack,
}: PageProps & { query: string }) {
  const t = useBpT();
  const [channels, setChannels] = useState(false);
  const [order, setOrder] = useState("");
  const orders = abilities?.searchOptions.sorts ?? [];
  const first = useCallback(
    (signal: AbortSignal) =>
      channels
        ? askSite<SitePage<SiteItem>>(site.id, "searchChannels", { query }, signal)
        : askSite<SitePage<SiteItem>>(site.id, "search", { query, order }, signal),
    [site.id, query, channels, order],
  );
  const list = useSiteList<SiteItem>(site.id, first);
  return (
    <BpRoom
      title={t("Results for {q}", { q: query })}
      hidden={hidden}
      returnKey={returnKey}
      onBack={onBack}
    >
      <div data-bp-rail-row={0}>
        <BpChipRow>
          <BpChip
            label={t("Everything")}
            selected={!channels}
            autofocus
            restoreKey="site-search:all"
            onSelect={() => setChannels(false)}
          />
          {abilities?.searchChannels && (
            <BpChip
              label={t("Channels")}
              selected={channels}
              restoreKey="site-search:channels"
              onSelect={() => setChannels(true)}
            />
          )}
          {!channels && orders.length > 1 && <BpChipDivider />}
          {!channels &&
            orders.length > 1 &&
            ["", ...orders].map((name) => (
              <BpChip
                key={name}
                label={name ? optionText(t, name) : t("Best match")}
                selected={order === name}
                restoreKey={`site-search:order:${name}`}
                onSelect={() => setOrder(name)}
              />
            ))}
        </BpChipRow>
      </div>
      <BpSiteFeed
        list={list}
        empty={t("Nothing found for {query}.", { query })}
        takesRing
        onOpen={onOpen}
      />
    </BpRoom>
  );
}

export function BpSiteChannelPage({
  site,
  url,
  name,
  abilities,
  hidden,
  returnKey,
  onOpen,
  onBack,
}: PageProps & { url: string; name: string }) {
  const t = useBpT();
  const lang = useUiLanguage();
  const [about, setAbout] = useState<SiteChannel | null>(null);
  const kinds = abilities?.channelOptions.types ?? [];
  const orders = abilities?.channelOptions.sorts ?? [];
  const [kind, setKind] = useState("");
  const [order, setOrder] = useState("");
  const shownKind = kind || PREFERRED_KINDS.find((k) => kinds.includes(k)) || kinds[0] || "";
  const ready = abilities !== null;

  // Only dresses the page. The videos below load without it.
  useEffect(() => {
    const control = new AbortController();
    askSite<SiteChannel>(site.id, "channel", { url }, control.signal).then(
      (channel) => !control.signal.aborted && setAbout(channel),
      () => {},
    );
    return () => control.abort();
  }, [site.id, url]);

  const first = useCallback(
    (signal: AbortSignal) =>
      askSite<SitePage<SiteItem>>(
        site.id,
        "channelContents",
        { url, type: shownKind, order },
        signal,
      ),
    [site.id, url, shownKind, order],
  );
  const list = useSiteList<SiteItem>(site.id, ready ? first : null);
  return (
    <BpRoom
      title={about?.name || name}
      note={
        about?.subscribers
          ? t("{count} followers", { count: shortNumber(about.subscribers, lang) })
          : undefined
      }
      hidden={hidden}
      returnKey={returnKey}
      onBack={onBack}
    >
      <div data-bp-rail-row={0}>
        <BpChipRow>
          {kinds.length > 1 ? (
            kinds.map((k, i) => (
              <BpChip
                key={k}
                label={optionText(t, k)}
                selected={k === shownKind}
                autofocus={i === 0}
                restoreKey={`site-channel:kind:${k}`}
                onSelect={() => setKind(k)}
              />
            ))
          ) : (
            <BpChip
              label={t("Refresh")}
              autofocus
              restoreKey="site-channel:again"
              onSelect={list.restart}
            />
          )}
          {orders.length > 1 && <BpChipDivider />}
          {orders.length > 1 &&
            orders.map((o) => (
              <BpChip
                key={o}
                label={optionText(t, o)}
                selected={(order || orders[0]) === o}
                restoreKey={`site-channel:order:${o}`}
                onSelect={() => setOrder(o)}
              />
            ))}
        </BpChipRow>
      </div>
      <BpSiteFeed list={list} empty={t("Nothing here yet.")} takesRing onOpen={onOpen} />
    </BpRoom>
  );
}

export function BpSitePlaylistPage({
  site,
  url,
  name,
  hidden,
  returnKey,
  onOpen,
  onBack,
}: PageProps & { url: string; name: string }) {
  const t = useBpT();
  const [title, setTitle] = useState(name);
  const first = useCallback(
    async (signal: AbortSignal) => {
      const got = await askSite<{ about: Partial<SiteVideo>; page: SitePage<SiteItem> }>(
        site.id,
        "playlist",
        { url },
        signal,
      );
      if (got.about.name) setTitle(got.about.name);
      return got.page;
    },
    [site.id, url],
  );
  const list = useSiteList<SiteItem>(site.id, first);
  return (
    <BpRoom title={title} hidden={hidden} returnKey={returnKey} onBack={onBack}>
      <div data-bp-rail-row={0}>
        <BpChipRow>
          <BpChip
            label={t("Refresh")}
            autofocus
            restoreKey="site-playlist:again"
            onSelect={list.restart}
          />
        </BpChipRow>
      </div>
      <BpSiteFeed list={list} empty={t("Nothing here yet.")} takesRing onOpen={onOpen} />
    </BpRoom>
  );
}

export function BpSiteVideoPage({
  site,
  url,
  name,
  abilities,
  hidden,
  returnKey,
  onOpen,
  onBack,
}: PageProps & { url: string; name: string }) {
  const t = useBpT();
  const lang = useUiLanguage();
  const { openPlayer } = useView();
  const studio = useBpStudio();
  const [details, setDetails] = useState<SiteDetails | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [quality, setQuality] = useState("");
  const [opening, setOpening] = useState(false);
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

  const choices = details ? tvChoices(details) : [];
  const chosen = choices.find((choice) => choice.label === quality) ?? choices[0];

  const play = async () => {
    if (opening) return;
    if (!details) {
      if (error) setAttempt((n) => n + 1);
      return;
    }
    const control = new AbortController();
    playing.current = control;
    setOpening(true);
    setError(null);
    try {
      const now = Date.now() - loadedAt.current > FRESH_MS ? await load(control.signal) : details;
      const fresh = tvChoices(now);
      const choice = fresh.find((c) => c.label === quality) ?? fresh[0];
      if (choice) {
        const src = await sitePlayerSrc(
          { id: site.id, name: site.config.name },
          now,
          choice,
          control.signal,
        );
        if (!control.signal.aborted) openPlayer(src);
      }
    } catch (problem) {
      if (!control.signal.aborted) setError(problem);
    }
    if (!control.signal.aborted) setOpening(false);
  };

  const related = useCallback(
    (signal: AbortSignal) => askSite<SitePage<SiteItem>>(site.id, "related", { url }, signal),
    [site.id, url],
  );
  const hasRelated = !!details && abilities?.related === true;
  const list = useSiteList<SiteItem>(site.id, hasRelated ? related : null);

  const picture = details ? pictureFor(details.pictures, 720) : "";
  const src = useProxiedImageSrc(/^https?:/i.test(picture) ? picture : undefined);
  const author = details?.author;
  const facts = details
    ? [
        author?.name,
        details.views ? viewsText(t, details.views, lang) : "",
        details.date !== null ? sinceText(details.date, lang) : "",
        details.duration ? clock(details.duration) : "",
      ].filter(Boolean)
    : [];
  const status = error
    ? siteErrorText(t, error)
    : !details || opening
      ? t("Loading…")
      : choices.length
        ? null
        : whyNotText(t, whyNotPlayable(details));

  const playText = error ? t("Try again") : details?.live ? t("Watch live") : t("Play");

  let rows = 0;
  return (
    <BpRoom
      title={details?.name || name}
      note={facts.join(" · ")}
      status={status}
      hidden={hidden}
      returnKey={returnKey}
      onBack={onBack}
    >
      <div data-bp-rail-row={rows++}>
        {studio ? (
          <div data-bp-row className="flex items-center gap-[clamp(12px,1vw,20px)]">
            <BpsButton
              tone="primary"
              icon={<Play size={20} fill="currentColor" strokeWidth={0} />}
              autofocus
              restoreKey="site-video:play"
              onSelect={() => void play()}
            >
              {playText}
            </BpsButton>
            {author?.name && author.url && (
              <BpsButton
                restoreKey="site-video:channel"
                onSelect={() => onOpen({ kind: "channel", url: author.url, name: author.name })}
              >
                {author.name}
              </BpsButton>
            )}
          </div>
        ) : (
          <BpChipRow>
            <BpChip
              label={playText}
              autofocus
              selected
              restoreKey="site-video:play"
              onSelect={() => void play()}
            />
            {author?.name && author.url && (
              <BpChip
                label={author.name}
                restoreKey="site-video:channel"
                onSelect={() => onOpen({ kind: "channel", url: author.url, name: author.name })}
              />
            )}
          </BpChipRow>
        )}
      </div>
      {choices.length > 1 && (
        <div data-bp-rail-row={rows++}>
          <BpChipRow>
            {choices.map((choice) => (
              <BpChip
                key={choice.label}
                label={choice.label === "Auto" ? t("Auto") : choice.label}
                selected={choice === chosen}
                restoreKey={`site-video:quality:${choice.label}`}
                onSelect={() => setQuality(choice.label)}
              />
            ))}
          </BpChipRow>
        </div>
      )}
      {src && (
        <div className="relative aspect-video w-[clamp(320px,38vw,760px)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)] bg-[var(--bp-panel)]">
          <BpArt src={src} className="object-cover" />
        </div>
      )}
      {details?.description && (
        <BpTextRow index={rows++} restoreKey="site-video:about" clamp="line-clamp-[12]">
          {details.description}
        </BpTextRow>
      )}
      {hasRelated && (
        <>
          <h2 className={HEADING}>{t("More like this")}</h2>
          <BpSiteFeed list={list} empty={t("Nothing here yet.")} onOpen={onOpen} />
        </>
      )}
    </BpRoom>
  );
}
