import { useCallback, useEffect, useRef, useState } from "react";
import type { SiteAbilities, SiteItem, SitePage } from "@/lib/addon-formats/grayjay";
import { useProfiles } from "@/lib/profiles";
import { askSite, siteAbilities } from "@/lib/video-sites/runtime";
import { useVideoSites } from "@/lib/video-sites/sites";
import { loadSites, type InstalledSite } from "@/lib/video-sites/store";
import type { SitePageRef } from "@/views/video-sites/pages";
import { useSiteList } from "@/views/video-sites/use-site-list";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import { BpField, BpPhoneChip, BpRoom } from "../extensions/bp-room";
import { currentBpFocus } from "../use-bp-focus";
import { BpSiteFeed } from "./bp-site-feed";
import { BpSiteManage } from "./bp-site-manage";
import {
  BpSiteChannelPage,
  BpSitePlaylistPage,
  BpSiteSearchPage,
  BpSiteVideoPage,
} from "./bp-site-pages";

/** The pages behind the open one stay loaded, and a TV stick has room for few. */
const MAX_PAGES = 5;

type Opened = { id: number; page: Exclude<SitePageRef, { kind: "home" }>; returnKey?: string };

const ANY: SiteAbilities = {
  home: true,
  suggest: false,
  search: true,
  searchChannels: false,
  channel: true,
  playlist: true,
  comments: false,
  related: false,
  searchOptions: { types: [], sorts: [], filters: [] },
  channelOptions: { types: [], sorts: [], filters: [] },
};

let lastSite = "";

const ringKey = () =>
  currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"))?.dataset.bpRestoreKey;

export function BpSites() {
  const { activeProfile } = useProfiles();
  const sites = useVideoSites();
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState(lastSite);
  const [managing, setManaging] = useState(false);

  useEffect(() => {
    let gone = false;
    void loadSites().finally(() => !gone && setReady(true));
    return () => {
      gone = true;
    };
  }, []);

  if (activeProfile?.kid || !ready) return null;

  const pick = (id: string) => {
    lastSite = id;
    setChosen(id);
  };
  const site = sites.find((s) => s.id === chosen) ?? sites[0];
  if (!site || managing)
    return (
      <BpSiteManage
        onAdded={pick}
        returnKey="sites:manage"
        onBack={managing ? () => setManaging(false) : undefined}
      />
    );
  return (
    <SiteRoom
      key={`${site.id}:${site.config.version}`}
      site={site}
      sites={sites}
      onSite={pick}
      onManage={() => setManaging(true)}
    />
  );
}

function SiteRoom({
  site,
  sites,
  onSite,
  onManage,
}: {
  site: InstalledSite;
  sites: InstalledSite[];
  onSite: (id: string) => void;
  onManage: () => void;
}) {
  const t = useBpT();
  const [query, setQuery] = useState("");
  const [abilities, setAbilities] = useState<SiteAbilities | null>(null);
  const [path, setPath] = useState<Opened[]>([]);
  const count = useRef(0);

  useEffect(() => {
    let gone = false;
    siteAbilities(site.id).then(
      (got) => !gone && setAbilities(got),
      () => !gone && setAbilities(ANY),
    );
    return () => {
      gone = true;
    };
  }, [site.id]);

  const first = useCallback(
    (signal: AbortSignal) => askSite<SitePage<SiteItem>>(site.id, "home", {}, signal),
    [site.id],
  );
  const list = useSiteList<SiteItem>(site.id, first);

  const open = useCallback((page: SitePageRef) => {
    if (page.kind === "home") return;
    const entry: Opened = { id: ++count.current, page, returnKey: ringKey() ?? "sites:search" };
    setPath((now) => [...now, entry].slice(-MAX_PAGES));
  }, []);
  const back = useCallback(() => setPath((now) => now.slice(0, -1)), []);

  const search = () => {
    const text = query.trim();
    if (text) open({ kind: "search", query: text });
  };

  let rows = 0;
  return (
    <>
      <BpRoom title={t("Video sites")} hidden={path.length > 0}>
        <div data-bp-rail-row={rows++}>
          <BpChipRow>
            {sites.map((s) => (
              <BpChip
                key={s.id}
                label={s.config.name}
                selected={s.id === site.id}
                autofocus={s.id === site.id}
                restoreKey={`sites:${s.id}`}
                onSelect={() => s.id !== site.id && onSite(s.id)}
              />
            ))}
            <BpChipDivider />
            <BpChip label={t("Manage sites")} restoreKey="sites:manage" onSelect={onManage} />
          </BpChipRow>
        </div>
        {abilities?.search !== false && (
          <>
            <BpField
              index={rows++}
              label={t("Search {name}", { name: site.config.name })}
              value={query}
              placeholder=""
              onChange={setQuery}
              onSubmit={search}
            />
            <div data-bp-rail-row={rows++}>
              <BpChipRow>
                <BpChip
                  label={t("Search")}
                  disabled={!query.trim()}
                  restoreKey="sites:search"
                  onSelect={search}
                />
                <BpPhoneChip />
              </BpChipRow>
            </div>
          </>
        )}
        <BpSiteFeed
          list={list}
          empty={t("This site has nothing on its home page. Try a search.")}
          onOpen={open}
        />
      </BpRoom>
      {path.map(({ id, page, returnKey }, at) => {
        const props = {
          site,
          abilities,
          hidden: at < path.length - 1,
          returnKey,
          onOpen: open,
          onBack: back,
        };
        switch (page.kind) {
          case "search":
            return <BpSiteSearchPage key={id} {...props} query={page.query} />;
          case "channel":
            return <BpSiteChannelPage key={id} {...props} url={page.url} name={page.name} />;
          case "playlist":
            return <BpSitePlaylistPage key={id} {...props} url={page.url} name={page.name} />;
          case "video":
            return <BpSiteVideoPage key={id} {...props} url={page.url} name={page.name} />;
        }
      })}
    </>
  );
}
