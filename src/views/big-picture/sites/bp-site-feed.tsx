import { useEffect, useRef, useState, type ReactNode } from "react";
import { ListVideo, UserRound } from "lucide-react";
import type { SiteItem } from "@/lib/addon-formats/grayjay";
import { useUiLanguage } from "@/lib/i18n";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { clock, shortNumber, siteErrorText, sinceText, viewsText } from "@/views/video-sites/copy";
import type { SitePageRef } from "@/views/video-sites/pages";
import type { SiteList } from "@/views/video-sites/use-site-list";
import { pictureFor } from "@/views/video-sites/video-card";
import { BpActionRow } from "../bp-action-row";
import { BpArt } from "../bp-art-img";
import { BpGrid } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { NOTE } from "../extensions/bp-room";
import { BpsBadge, BpsEmptyState, BpsSkeleton, BpsWideCard, useBpStudio } from "../studio";
import { currentBpFocus, setBpFocus } from "../use-bp-focus";

const COLUMNS = "repeat(auto-fill, minmax(clamp(220px, 20vw, 400px), 1fr))";
/** Cards from the end at which the next page is asked for. */
const AHEAD = 8;
const PAGE_AT_ONCE = 24;

export function BpSiteFeed({
  list,
  empty,
  takesRing,
  onOpen,
}: {
  list: SiteList<SiteItem>;
  empty: string;
  /** The page opened for this list, so its first card takes the ring when it comes. */
  takesRing?: boolean;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const box = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(PAGE_AT_ONCE);
  const landed = useRef(false);
  const any = list.items.length > 0;

  useEffect(() => {
    if (!any) setRoom(PAGE_AT_ONCE);
  }, [any]);

  useEffect(() => {
    if (!takesRing || !any || landed.current) return;
    landed.current = true;
    const root = document.querySelector<HTMLElement>("[data-bp-root]");
    const at = currentBpFocus(root);
    // Only from the page's own first button. Someone who moved on is left alone.
    if (at && !at.matches("[data-bp-autofocus='true']")) return;
    const first = box.current?.querySelector<HTMLElement>("[data-bp-focusable]");
    if (first && !first.closest("[inert]")) setBpFocus(first, { silent: true });
  }, [takesRing, any]);

  // Only what is near is drawn. A card close to the end brings in the next ones.
  const near = (at: number) => {
    if (at >= room - AHEAD && room < list.items.length) setRoom((n) => n + PAGE_AT_ONCE);
    if (at >= list.items.length - AHEAD && list.more && !list.loading && !list.error) list.next();
  };

  return (
    <div ref={box}>
      {any && (
        <BpGrid columns={COLUMNS}>
          {list.items.slice(0, room).map((item, i) => (
            <SiteTile
              key={`${i}:${item.url}`}
              item={item}
              restoreKey={`site-card:${item.url}`}
              onFocus={() => near(i)}
              onOpen={onOpen}
            />
          ))}
        </BpGrid>
      )}
      {list.error ? (
        <BpActionRow
          index={-1}
          restoreKey="site-feed:again"
          name={siteErrorText(t, list.error)}
          note=""
          action={t("Try again")}
          onPress={any && list.more ? list.next : list.restart}
        />
      ) : studio && list.loading ? (
        <div role="status" aria-label={t("Loading…")}>
          <BpGrid columns={COLUMNS}>
            {Array.from({ length: any ? 4 : 8 }, (_, i) => (
              <BpsSkeleton key={i} className="aspect-video" />
            ))}
          </BpGrid>
        </div>
      ) : studio && !any ? (
        <div role="status">
          <BpsEmptyState icon={<ListVideo size={28} strokeWidth={1.8} />} title={empty} />
        </div>
      ) : (
        <p role="status" className={NOTE}>
          {list.loading ? t("Loading…") : any ? "" : empty}
        </p>
      )}
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <b className="absolute bottom-[8px] end-[8px] flex items-center gap-1 rounded-[6px] bg-black/75 px-[7px] py-[2px] text-[clamp(11px,1.5vh,17px)] font-semibold tabular-nums text-white">
      {children}
    </b>
  );
}

function SiteTile({
  item,
  restoreKey,
  onFocus,
  onOpen,
}: {
  item: SiteItem;
  restoreKey: string;
  onFocus: () => void;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useBpT();
  const lang = useUiLanguage();
  const studio = useBpStudio();
  const channel = item.type === "channel";
  const picture = channel ? item.icon : pictureFor(item.pictures, 360);
  const src = useProxiedImageSrc(/^https?:/i.test(picture) ? picture : undefined);
  const kind =
    item.type === "video" || item.type === "playlist" || item.type === "channel" ? item.type : null;
  const facts = channel
    ? item.subscribers !== null
      ? t("{count} followers", { count: shortNumber(item.subscribers, lang) })
      : ""
    : kind === null
      ? t("This can't be opened on a TV.")
      : [
          item.author?.name,
          item.views !== null && item.views > 0 ? viewsText(t, item.views, lang) : "",
          item.date !== null ? sinceText(item.date, lang) : "",
        ]
          .filter(Boolean)
          .join(" · ");
  if (studio && !channel)
    return (
      <BpsWideCard
        fluid
        title={item.name}
        subtitle={facts}
        image={src}
        restoreKey={restoreKey}
        onFocus={onFocus}
        onSelect={() => kind && onOpen({ kind, url: item.url, name: item.name })}
        topLeft={
          item.type !== "playlist" && item.live ? (
            <BpsBadge tone="danger">{t("Live")}</BpsBadge>
          ) : undefined
        }
        timeLeft={
          item.type === "playlist" ? (
            <>
              <ListVideo size={15} />
              {item.count ? item.count : t("Playlist")}
            </>
          ) : !item.live && item.duration ? (
            clock(item.duration)
          ) : undefined
        }
      />
    );
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-restore-key={restoreKey}
      aria-disabled={kind === null || undefined}
      onFocus={onFocus}
      onClick={() => {
        if (!kind) return;
        SFX.click();
        onOpen({ kind, url: item.url, name: item.name });
      }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] text-start"
    >
      <span className="relative grid aspect-video w-full place-items-center overflow-hidden bg-[var(--bp-panel-2)] text-ink-subtle">
        {channel && !src && <UserRound size={44} strokeWidth={1.6} />}
        {src && <BpArt src={src} className={channel ? "object-contain" : "object-cover"} />}
        {item.type === "playlist" ? (
          <Badge>
            <ListVideo size={15} />
            {item.count ? item.count : t("Playlist")}
          </Badge>
        ) : !channel && item.live ? (
          <Badge>{t("Live")}</Badge>
        ) : !channel && item.duration ? (
          <Badge>{clock(item.duration)}</Badge>
        ) : null}
      </span>
      <span className="flex min-h-[clamp(74px,10.6vh,124px)] flex-col gap-[3px] px-[clamp(10px,0.9vw,18px)] py-[clamp(7px,1vh,12px)]">
        <span
          dir="auto"
          className="line-clamp-2 text-[clamp(13px,1.8vh,21px)] font-semibold leading-[1.25] text-ink"
        >
          {item.name}
        </span>
        <span className="truncate text-[clamp(11.5px,1.5vh,17px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
          {facts}
        </span>
      </span>
    </button>
  );
}
