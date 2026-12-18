import { useCallback, useEffect, useState } from "react";
import type {
  SiteAbilities,
  SiteChannel,
  SiteItem,
  SitePage,
  SiteVideo,
} from "@/lib/addon-formats/grayjay";
import { Dropdown } from "@/components/dropdown";
import { useT, useUiLanguage } from "@/lib/i18n";
import { askSite } from "@/lib/video-sites/runtime";
import { optionText, shortNumber } from "./copy";
import type { SitePageRef } from "./pages";
import { SiteFeed } from "./site-feed";
import { PersonIcon } from "./video-card";

const PREFERRED_KINDS = ["MIXED", "VIDEOS"];

export function ChannelPage({
  siteId,
  url,
  name,
  abilities,
  onOpen,
}: {
  siteId: string;
  url: string;
  name: string;
  abilities: SiteAbilities | null;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const lang = useUiLanguage();
  const [about, setAbout] = useState<SiteChannel | null>(null);
  const kinds = abilities?.channelOptions.types ?? [];
  const orders = abilities?.channelOptions.sorts ?? [];
  const [kind, setKind] = useState("");
  const [order, setOrder] = useState("");
  const shownKind = kind || PREFERRED_KINDS.find((k) => kinds.includes(k)) || kinds[0] || "";

  // Only dresses the page. The videos below load without it.
  useEffect(() => {
    const control = new AbortController();
    setAbout(null);
    askSite<SiteChannel>(siteId, "channel", { url }, control.signal).then(
      (channel) => !control.signal.aborted && setAbout(channel),
      () => {},
    );
    return () => control.abort();
  }, [siteId, url]);

  const ready = abilities !== null;
  const first = useCallback(
    (signal: AbortSignal) =>
      askSite<SitePage<SiteItem>>(
        siteId,
        "channelContents",
        { url, type: shownKind, order },
        signal,
      ),
    [siteId, url, shownKind, order],
  );

  return (
    <SiteFeed
      siteId={siteId}
      first={ready ? first : null}
      empty={t("Nothing here yet.")}
      onOpen={onOpen}
      lead={
        <header className="flex flex-col gap-5">
          {about && /^https?:\/\//i.test(about.banner) && (
            <img
              src={about.banner}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              className="h-40 w-full rounded-2xl object-cover"
            />
          )}
          <div className="flex flex-wrap items-center gap-5">
            <PersonIcon url={about?.icon ?? ""} size={76} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h1 className="truncate font-display text-[30px] font-medium tracking-tight text-ink">
                {about?.name || name}
              </h1>
              {about?.subscribers != null && about.subscribers > 0 && (
                <p className="text-[13px] text-ink-subtle">
                  {t("{count} followers", { count: shortNumber(about.subscribers, lang) })}
                </p>
              )}
              {about?.description && (
                <p className="line-clamp-2 max-w-[80ch] text-[13px] text-ink-muted" dir="auto">
                  {about.description}
                </p>
              )}
            </div>
            {kinds.length > 1 && (
              <Dropdown
                ariaLabel={t("Kind")}
                value={shownKind}
                options={kinds.map((k) => ({ value: k, label: optionText(t, k) }))}
                onChange={setKind}
              />
            )}
            {orders.length > 1 && (
              <Dropdown
                ariaLabel={t("Order")}
                value={order || orders[0]}
                options={orders.map((o) => ({ value: o, label: optionText(t, o) }))}
                onChange={setOrder}
              />
            )}
          </div>
        </header>
      }
    />
  );
}

export function PlaylistPage({
  siteId,
  url,
  name,
  onOpen,
}: {
  siteId: string;
  url: string;
  name: string;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(name);
  const first = useCallback(
    async (signal: AbortSignal) => {
      const got = await askSite<{ about: Partial<SiteVideo>; page: SitePage<SiteItem> }>(
        siteId,
        "playlist",
        { url },
        signal,
      );
      if (got.about.name) setTitle(got.about.name);
      return got.page;
    },
    [siteId, url],
  );
  return (
    <SiteFeed
      siteId={siteId}
      first={first}
      empty={t("Nothing here yet.")}
      onOpen={onOpen}
      lead={
        <h1 className="font-display text-[30px] font-medium tracking-tight text-ink">{title}</h1>
      }
    />
  );
}
