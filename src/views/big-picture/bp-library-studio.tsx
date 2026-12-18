import { useLayoutEffect, useRef } from "react";
import { Bookmark, Clock, FolderOpen, List, SearchX, Server, Star, WifiOff } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import { useSettings } from "@/lib/settings";
import { BpGrid } from "./bp-grid";
import { BpTile } from "./bp-tile";
import { useBpT } from "./bp-i18n";
import type { BpLibStatus, BpLibTab } from "./bp-library-types";
import {
  BpsButton,
  BpsEmptyState,
  BpsPageHeader,
  BpsSkeleton,
  BpsUnderlineTabs,
  type BpsTab,
} from "./studio";

export const STUDIO_POSTER_COLUMNS = "repeat(auto-fill, minmax(clamp(122px, 18.5vh, 200px), 1fr))";
export const STUDIO_WIDE_COLUMNS = "repeat(auto-fill, minmax(clamp(236px, 19vw, 400px), 1fr))";
export const STUDIO_GRID_GAP = "clamp(16px, 2.8vh, 32px) var(--bp-track-gap)";

export function BpLibraryStudioHeader({
  tabs,
  tab,
  count,
  seed,
  onTab,
}: {
  tabs: BpsTab<BpLibTab>[];
  tab: BpLibTab;
  count: number;
  /** True while the page has no card to land on, so the remote starts on the open tab. */
  seed: boolean;
  onTab: (tab: BpLibTab) => void;
}) {
  const t = useBpT();
  const ref = useRef<HTMLDivElement | null>(null);

  // BpsUnderlineTabs has no autofocus of its own.
  useLayoutEffect(() => {
    const el = seed ? ref.current?.querySelector('[role="tab"][aria-selected="true"]') : null;
    if (!el) return;
    el.setAttribute("data-bp-autofocus", "true");
    return () => el.removeAttribute("data-bp-autofocus");
  }, [seed, tab]);

  return (
    <div ref={ref} className="flex shrink-0 flex-col gap-[clamp(6px,1vh,14px)]">
      <BpsPageHeader
        title={
          <>
            {t("Library")}
            {count > 0 && (
              <span className="ms-[14px] text-[clamp(14px,2vh,22px)] font-normal tracking-normal text-ink-muted">
                {t(count === 1 ? "{n} title" : "{n} titles", { n: count })}
              </span>
            )}
          </>
        }
      />
      {/* Pulled out by the tab's own padding, so its text lines up with the title. */}
      <div className="-ms-[clamp(12px,1.1vw,22px)] [&>[data-bp-row]]:![contain-intrinsic-size:auto_44px]">
        <BpsUnderlineTabs
          label={t("Library")}
          tabs={tabs}
          value={tab}
          onChange={onTab}
          restoreKey="library-tab"
        />
      </div>
    </div>
  );
}

/** A poster with its name and "2022, Show" under it, as in the Mac library. */
export function BpLibraryStudioPoster({
  meta,
  autofocus,
  onSelect,
}: {
  meta: Meta;
  autofocus?: boolean;
  onSelect: (m: Meta) => void;
}) {
  const t = useBpT();
  const { settings } = useSettings();
  const year = /\d{4}/.exec(meta.releaseInfo ?? "")?.[0];
  const kind = meta.type === "movie" ? t("Movie") : meta.type === "series" ? t("Show") : "";
  const line = [year, kind].filter(Boolean).join(", ");
  // A captioned tile brings a wrapper with the row width, which has to fill the cell here.
  // Posters with the name already drawn on them come back as a bare button and take no line.
  return (
    <div className="flex min-w-0 flex-col [&>button+span]:hidden [&>div]:!w-full [&_[data-bp-tile-caption]]:!text-ink">
      <BpTile meta={meta} shape="poster" fluid caption onSelect={onSelect} autofocus={autofocus} />
      {line && !settings.hidePosterTitles && (
        <span className="block truncate text-start text-[clamp(12.5px,1.75vh,19px)] leading-[1.35] text-ink-muted">
          {line}
        </span>
      )}
    </div>
  );
}

export function BpLibraryStudioSkeleton({ wide }: { wide: boolean }) {
  return (
    <div aria-hidden>
      <BpGrid columns={wide ? STUDIO_WIDE_COLUMNS : STUDIO_POSTER_COLUMNS} gap={STUDIO_GRID_GAP}>
        {Array.from({ length: wide ? 9 : 16 }, (_, i) => (
          <div key={i} className="min-w-0">
            <BpsSkeleton className="w-full" style={{ aspectRatio: wide ? "16 / 9" : "2 / 3" }} />
            {!wide && (
              <>
                <BpsSkeleton className="mt-[12px] h-[12px] w-3/4" />
                <BpsSkeleton className="mt-[8px] h-[10px] w-1/2" />
              </>
            )}
          </div>
        ))}
      </BpGrid>
    </div>
  );
}

const ICONS: Partial<Record<BpLibTab, typeof Bookmark>> = {
  history: Clock,
  local: FolderOpen,
  "media-servers": Server,
  lists: List,
  favorites: Star,
};

export function BpLibraryStudioEmpty({
  tab,
  status,
  service,
  signedIn,
  filtered,
  hidden,
  onClearFilters,
  onRetry,
  onSettings,
}: {
  tab: BpLibTab;
  status: BpLibStatus;
  /** Name of the service behind this tab, when there is one. */
  service?: string;
  signedIn: boolean;
  /** There are titles here, the filters hide all of them. */
  filtered: boolean;
  hidden: number;
  onClearFilters: () => void;
  onRetry: () => void;
  onSettings: () => void;
}) {
  const t = useBpT();

  if (status === "error")
    return (
      <BpsEmptyState
        icon={<WifiOff size={28} strokeWidth={1.75} />}
        title={
          service ? t("Couldn't reach {name}", { name: service }) : t("Couldn't load your library")
        }
        description={t("Check your connection, then try again.")}
        action={<BpsButton onSelect={onRetry}>{t("Try again")}</BpsButton>}
      />
    );

  if (filtered)
    return (
      <BpsEmptyState
        icon={<SearchX size={28} strokeWidth={1.75} />}
        title={t("No matches for these filters.")}
        action={<BpsButton onSelect={onClearFilters}>{t("Clear filters")}</BpsButton>}
      />
    );

  const Icon = ICONS[tab] ?? Bookmark;
  const settings = <BpsButton onSelect={onSettings}>{t("Open Settings")}</BpsButton>;
  let title = t("Nothing here yet");
  let description: string | undefined;
  let action: typeof settings | undefined;

  if (tab === "library") {
    title = t("Nothing saved yet");
    description = signedIn
      ? t("Add a title from any details page.")
      : t("Sign in to Stremio or connect Trakt in Settings to see your library here.");
    action = signedIn ? undefined : settings;
  } else if (tab === "watchlist") {
    title = t("Your watchlist is empty");
    description = t("Add a title from any details page.");
  } else if (tab === "history") {
    title = t("Nothing watched yet");
    description = signedIn
      ? t("Press play on something.")
      : t("Sign in to Stremio or connect Trakt in Settings to see what you have been watching.");
    action = signedIn ? undefined : settings;
  } else if (tab === "local") {
    title = t("No files from your computer yet");
    description = t("Add a folder in Settings.");
    action = settings;
  } else if (tab === "lists") {
    title = t("You have no lists yet");
  } else if (tab === "favorites") {
    title = t("No favorites yet");
    description =
      hidden > 0
        ? t("Your {n} character and manga favorites live on the desktop Favorites tab.", {
            n: hidden,
          })
        : t("Save a movie or show to see it here.");
  }

  return (
    <BpsEmptyState
      icon={<Icon size={28} strokeWidth={1.75} />}
      title={title}
      description={description}
      action={action}
    />
  );
}
