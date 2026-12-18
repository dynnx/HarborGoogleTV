import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Search, Settings2, X } from "lucide-react";
import type { SiteAbilities, SiteItem, SitePage } from "@/lib/addon-formats/grayjay";
import { Dropdown } from "@/components/dropdown";
import { pushBackHandler } from "@/lib/back-intercept";
import { useT } from "@/lib/i18n";
import { useSessionState } from "@/lib/session-state";
import { useSettings } from "@/lib/settings";
import { askSite, siteAbilities } from "@/lib/video-sites/runtime";
import { checkSiteVersions, useVideoSites } from "@/lib/video-sites/sites";
import type { InstalledSite } from "@/lib/video-sites/store";
import { useView } from "@/lib/view";
import { useContentDrag } from "@/lib/window-drag";
import { ChannelPage, PlaylistPage } from "./channel-page";
import { optionText } from "./copy";
import { pushPage, type SitePageRef } from "./pages";
import { SiteFeed } from "./site-feed";
import { VideoPage } from "./video-page";

const SITE_KEY = "harbor.video-sites.site";
const HOME: SitePageRef[] = [{ kind: "home" }];

export function VideoSitesView({ active }: { active: boolean }) {
  const sites = useVideoSites();
  const { settings } = useSettings();
  const [chosen, setChosen] = useState(() => localStorage.getItem(SITE_KEY) ?? "");
  const site = sites.find((s) => s.id === chosen) ?? sites[0];
  useEffect(() => {
    if (active && settings.pluginsAutoCheck) void checkSiteVersions();
  }, [active, settings.pluginsAutoCheck]);
  if (!site) return <main className="flex-1" />;
  return (
    <SiteScreen
      // Another version or other settings can answer differently, so the pages start over.
      key={`${site.id}:${site.config.version}:${JSON.stringify(site.settings)}`}
      site={site}
      sites={sites}
      active={active}
      onSite={(id) => {
        localStorage.setItem(SITE_KEY, id);
        setChosen(id);
      }}
    />
  );
}

function SiteScreen({
  site,
  sites,
  active,
  onSite,
}: {
  site: InstalledSite;
  sites: InstalledSite[];
  active: boolean;
  onSite: (id: string) => void;
}) {
  const t = useT();
  const { openSettings } = useView();
  const contentDrag = useContentDrag();
  const [path, setPath] = useSessionState<SitePageRef[]>(`video-sites.path.${site.id}`, HOME);
  const [query, setQuery] = useState(() => {
    const last = [...path].reverse().find((p) => p.kind === "search");
    return last?.kind === "search" ? last.query : "";
  });
  const [abilities, setAbilities] = useState<SiteAbilities | null>(null);
  const main = useRef<HTMLElement>(null);
  const offsets = useRef<number[]>([]);
  const depth = path.length;

  useEffect(() => {
    let gone = false;
    // A plugin that can't even say this shows its error in the feed, which asks it next.
    siteAbilities(site.id).then(
      (got) => !gone && setAbilities(got),
      () =>
        !gone &&
        setAbilities({
          home: true,
          search: true,
          suggest: false,
          searchChannels: false,
          channel: true,
          playlist: true,
          comments: false,
          related: false,
          searchOptions: { types: [], sorts: [], filters: [] },
          channelOptions: { types: [], sorts: [], filters: [] },
        }),
    );
    return () => {
      gone = true;
    };
  }, [site.id]);

  const open = useCallback(
    (page: SitePageRef) => {
      offsets.current[depth - 1] = main.current?.scrollTop ?? 0;
      offsets.current.length = depth;
      setPath((before) => pushPage(before, page));
    },
    [depth, setPath],
  );
  const back = useCallback(() => setPath((before) => before.slice(0, -1)), [setPath]);

  useLayoutEffect(() => {
    main.current?.scrollTo({ top: offsets.current[depth - 1] ?? 0, behavior: "instant" });
  }, [depth]);

  useEffect(() => {
    if (!active || depth < 2) return;
    return pushBackHandler(() => {
      back();
      return true;
    });
  }, [active, depth, back]);

  const search = () => {
    const asked = query.trim();
    if (!asked) return;
    const top = path[depth - 1];
    if (top.kind === "search") {
      if (top.query === asked) return;
      offsets.current.length = depth - 1;
      setPath([...path.slice(0, -1), { kind: "search", query: asked }]);
      main.current?.scrollTo({ top: 0, behavior: "instant" });
    } else open({ kind: "search", query: asked });
  };

  return (
    <main ref={main} className="flex-1 overflow-y-auto px-12 pb-24 pt-28">
      <div {...contentDrag} className="flex flex-col gap-8">
        <header className="flex flex-wrap items-center gap-3">
          {depth > 1 && (
            <button
              type="button"
              onClick={back}
              aria-label={t("Back")}
              className="grid h-11 w-11 place-items-center rounded-full border border-edge-soft bg-elevated/40 text-ink transition-colors hover:bg-elevated/70"
            >
              <ChevronLeft size={19} className="dir-icon" />
            </button>
          )}
          {sites.length > 1 ? (
            <Dropdown
              ariaLabel={t("Video site")}
              value={site.id}
              options={sites.map((s) => ({
                value: s.id,
                label: s.config.name,
                left: <SiteIcon site={s} size={20} />,
              }))}
              onChange={onSite}
            />
          ) : (
            <span className="flex items-center gap-2.5 pe-2">
              <SiteIcon site={site} size={26} />
              <strong className="text-[16px] font-semibold text-ink">{site.config.name}</strong>
            </span>
          )}
          {abilities?.search !== false && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
              className="relative h-11 min-w-[220px] max-w-[420px] flex-1"
            >
              <Search
                size={16}
                className="absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("Search {name}", { name: site.config.name })}
                aria-label={t("Search {name}", { name: site.config.name })}
                spellCheck={false}
                className="h-full w-full rounded-full border border-edge-soft bg-elevated/40 ps-10 pe-9 text-[14px] text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-edge"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={t("Clear")}
                  className="absolute end-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-canvas/60 hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </form>
          )}
          <button
            type="button"
            onClick={() => openSettings("plugins", "video-sites")}
            className="ms-auto flex h-10 items-center gap-2 rounded-full border border-edge-soft bg-elevated/40 px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-elevated/70"
          >
            <Settings2 size={15} className="text-ink-subtle" />
            {t("Manage sites")}
          </button>
        </header>

        {path.map((page, i) => (
          <div
            key={`${i}:${page.kind}:${"url" in page ? page.url : "query" in page ? page.query : ""}`}
            hidden={i !== depth - 1}
          >
            <SitePageBody site={site} page={page} abilities={abilities} onOpen={open} />
          </div>
        ))}
      </div>
    </main>
  );
}

export function SiteIcon({ site, size }: { site: InstalledSite; size: number }) {
  return site.config.icon ? (
    <img
      src={site.config.icon}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      className="shrink-0 rounded-[5px] object-contain"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className="grid shrink-0 place-items-center rounded-[5px] bg-elevated text-[11px] font-bold text-ink-subtle"
      style={{ width: size, height: size }}
    >
      {site.config.name.charAt(0).toUpperCase()}
    </span>
  );
}

function SitePageBody({
  site,
  page,
  abilities,
  onOpen,
}: {
  site: InstalledSite;
  page: SitePageRef;
  abilities: SiteAbilities | null;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const home = useCallback(
    (signal: AbortSignal) => askSite<SitePage<SiteItem>>(site.id, "home", {}, signal),
    [site.id],
  );
  switch (page.kind) {
    case "home":
      return (
        <SiteFeed
          siteId={site.id}
          first={home}
          empty={t("This site has nothing on its home page. Try a search.")}
          onOpen={onOpen}
        />
      );
    case "search":
      return (
        <SearchPage siteId={site.id} query={page.query} abilities={abilities} onOpen={onOpen} />
      );
    case "channel":
      return (
        <ChannelPage
          siteId={site.id}
          url={page.url}
          name={page.name}
          abilities={abilities}
          onOpen={onOpen}
        />
      );
    case "playlist":
      return <PlaylistPage siteId={site.id} url={page.url} name={page.name} onOpen={onOpen} />;
    case "video":
      return (
        <VideoPage
          site={{ id: site.id, name: site.config.name }}
          url={page.url}
          name={page.name}
          abilities={abilities}
          onOpen={onOpen}
        />
      );
  }
}

function SearchPage({
  siteId,
  query,
  abilities,
  onOpen,
}: {
  siteId: string;
  query: string;
  abilities: SiteAbilities | null;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const [channels, setChannels] = useState(false);
  const [order, setOrder] = useState("");
  const orders = abilities?.searchOptions.sorts ?? [];
  const first = useCallback(
    (signal: AbortSignal) =>
      channels
        ? askSite<SitePage<SiteItem>>(siteId, "searchChannels", { query }, signal)
        : askSite<SitePage<SiteItem>>(siteId, "search", { query, order }, signal),
    [siteId, query, channels, order],
  );
  return (
    <SiteFeed
      siteId={siteId}
      first={first}
      empty={t("Nothing found for {query}.", { query })}
      onOpen={onOpen}
      lead={
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="me-auto text-[20px] font-semibold tracking-tight text-ink">
            {t("Results for {q}", { q: query })}
          </h1>
          {abilities?.searchChannels && (
            <Dropdown
              ariaLabel={t("Kind")}
              value={channels ? "channels" : "videos"}
              options={[
                { value: "videos", label: t("Videos") },
                { value: "channels", label: t("Channels") },
              ]}
              onChange={(v) => setChannels(v === "channels")}
            />
          )}
          {!channels && orders.length > 0 && (
            <Dropdown
              ariaLabel={t("Order")}
              value={order}
              options={[
                { value: "", label: t("Best match") },
                ...orders.map((o) => ({ value: o, label: optionText(t, o) })),
              ]}
              onChange={setOrder}
            />
          )}
        </div>
      }
    />
  );
}
