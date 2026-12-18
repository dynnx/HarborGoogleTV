import { useEffect, useMemo, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import type { LibraryItem } from "@/lib/stremio";
import type { HomeRow } from "@/views/home/home-types";
import { goBigPictureTab, pushBigPicture } from "@/lib/big-picture";
import { isAndroidTv } from "@/lib/platform";
import { useSettings, type StreamingService } from "@/lib/settings";
import { useMobileCw, useMobileCwReady } from "@/views/mobile/mobile-cw-row";
import { useBpCwAdvance } from "./use-bp-cw";
import { BpPageSkeleton } from "./bp-page-skeleton";
import { BpSpotlight } from "./bp-spotlight";
import { useBpHeroCycle } from "./use-bp-hero-cycle";
import { BpCwRow, cwMeta } from "./bp-cw-row";
import { seedBpMeta, unpinBpMeta } from "./bp-focus-meta";
import { BpRail, bpHeroMode, type BpRailEntry } from "./bp-rail";
import { useBpPagePhase } from "./bp-catalog-page";
import { useBpRail } from "./use-bp-rail";
import type { BpCollectionTarget } from "./use-bp-collections";
import { BpRow, bpRowShape, useBpNumerals } from "./bp-row";
import { BpOwnHomeRow } from "./bp-home-own-rows";
import { BpBandIdentity } from "./bp-section";
import { BpCollectionsRow } from "./bp-collections-row";
import { BpLiveRow } from "./bp-live-row";
import { BpServiceRow } from "./bp-service-row";
import { BpStreamingRow } from "./bp-streaming-row";
import { BpFeastRow, useBpChristmas } from "./bp-feast-row";
import { bpChristmasPlace, bpRowMix, CHRISTMAS_ROW } from "./bp-home-mix";
import { safeHomeRows } from "./bp-home-rows";
import { useBpCatalog } from "./use-bp-catalog";
import { bpOwnRowShown, useBpOwnRows } from "./use-bp-own-rows";
import {
  bpHomeSignature,
  bpRailSignature,
  useBpLayoutReflow,
  useBpPinnedRows,
} from "./use-bp-row-layout";
import { useBpT } from "./bp-i18n";
import { forgetBpPosition, forgetBpRowPosition } from "./bp-restore";
import type { BpRowLead } from "./bp-row-header";
import { BAND_SETTLE_MS, publishBpBand, useBpBandState } from "./use-bp-sections";
import { BpsButton, BpsEmptyState, useBpStudio } from "./studio";

const VISIBLE_ROWS = 60;
const SERVICES_SLOT = 2;
const NO_CW: LibraryItem[] = [];

// Out here so the rows they go to keep the same props from one render to the next.
const openService = (service: StreamingService) => pushBigPicture({ kind: "service", service });
const openCollection = (c: BpCollectionTarget) =>
  pushBigPicture({
    kind: "tmdb-collection",
    collectionId: c.collectionId,
    name: c.name,
    image: c.image,
  });

export function BpHome({ onSelect }: { onSelect: (m: Meta) => void }) {
  const { rows, loading, failed } = useBpCatalog();
  const cwAll = useBpCwAdvance(useMobileCw(40, true));
  const cwReady = useMobileCwReady();
  const { cwHidden, collectionsHidden } = useBpPinnedRows();
  const cw = useMemo(
    () => (cwReady && !cwHidden ? cwAll.slice(0, 16) : NO_CW),
    [cwAll, cwReady, cwHidden],
  );
  const t = useBpT();
  const studio = useBpStudio();
  const { settings } = useSettings();
  const numerals = useBpNumerals();
  const { band, art: bandArt } = useBpBandState(BAND_SETTLE_MS);
  const [identityUp, setIdentityUp] = useState(false);

  const services = useMemo(
    () =>
      settings.tmdbKey
        ? (Object.keys(settings.streaming) as StreamingService[]).filter(
            (s) => settings.streaming[s],
          )
        : [],
    [settings.tmdbKey, settings.streaming],
  );
  const showServices = services.length > 0;
  const showCollections = Boolean(settings.tmdbKey) && !collectionsHidden;
  const cwShown = !cwHidden && (!cwReady || cw.length > 0);
  // Harbor's own rows, Studio only. They never join `rows`: the hero, the Top 10 and the
  // first ring all read its first entry.
  const ownRows = useBpOwnRows(studio, cwAll, rows);
  const christmasOn = useBpChristmas() && studio;
  const layout = useMemo(() => safeHomeRows(settings.homeRows), [settings.homeRows]);
  const christmas = christmasOn
    ? bpChristmasPlace(
        layout,
        rows.map((row) => row.key),
      )
    : null;
  const homeSignature = bpHomeSignature(cwShown, showServices, showCollections, rows);
  const signature = bpRailSignature([
    homeSignature,
    ...ownRows.filter(bpOwnRowShown).map((row) => `${row.key}<${row.after ?? ""}`),
    ...(christmas ? [`${CHRISTMAS_ROW}<${christmas.after ?? ""}`] : []),
  ]);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const phase = useBpPagePhase(pageRef);
  const { railRef, activeRow, railShift } = useBpRail(
    bpRailSignature([signature, String(cw.length)]),
  );
  useBpLayoutReflow({ railRef, signature, routeKey: "home" });
  const head = rows.slice(0, SERVICES_SLOT);
  const tail = rows.slice(SERVICES_SLOT, VISIBLE_ROWS);

  const seedItem = cw[0];
  const seedMeta = rows[0]?.metas[0];
  const seed = useMemo(() => (seedItem ? cwMeta(seedItem) : seedMeta), [seedItem, seedMeta]);

  const heroPool = useMemo(() => (rows[0]?.metas ?? []).slice(0, 8), [rows]);
  useBpHeroCycle(heroPool, heroPool.length > 1 && !isAndroidTv());

  // Continue watching and the catalogs resolve at different moments. Emitting a
  // seed before both have settled hands data-bp-autofocus from one row to
  // another mid-flight, and the settle pass then drags the ring across with it.
  // Live only ever holds the seed provisionally: BpLiveRow renders nothing
  // without playlists, so latching it would leave the view with no autofocus at
  // all and park the ring in the top bar.
  const seedRowRef = useRef<"cw" | "catalog" | null>(null);
  if (seedRowRef.current === null && cwReady && !loading) {
    if (cw.length > 0) seedRowRef.current = "cw";
    else if (rows.length > 0) seedRowRef.current = "catalog";
  }
  const seedRow: "cw" | "catalog" | "live" = seedRowRef.current ?? "live";

  // Continue watching reorders by recency, so a remembered card points at a
  // different title on the way back. Home always opens on the first one, and
  // only that row forgets: every other row keeps its per-row memory.
  useEffect(() => {
    forgetBpPosition("home");
    forgetBpRowPosition("home", "cw");
    unpinBpMeta();
  }, []);

  useEffect(() => {
    unpinBpMeta();
    seedBpMeta(seed ?? null);
  }, [seed?.id]);

  useEffect(() => () => publishBpBand(null), []);

  // Only a band that owns its own backdrop has nothing better to put in the
  // hero. A card-owning band already has the focused title, so flashing its
  // label first just delays the hero and reads as the page loading twice.
  useEffect(() => {
    setIdentityUp(band?.owns === "band");
  }, [band]);

  // Every row declares the tab it belongs to, and that is the whole link-out
  // now: Left at the start of the row lands the ring on that tab rather than on
  // whichever tab is active, so a movies row reaches Movies in two presses where
  // the lead tile took three. The header prints the destination while the row
  // holds the ring, so the binding is taught rather than hidden.
  const catalogLead = (row: HomeRow): BpRowLead => ({
    rowKey: row.key,
    title: row.name,
    action: row.type === "series" ? t("All shows") : t("All movies"),
    tab: row.type === "series" ? "shows" : "movies",
  });

  if (loading && rows.length === 0 && cw.length === 0)
    return <BpPageSkeleton topClass="pt-[var(--bp-page-top)]" />;

  if (failed && rows.length === 0 && cw.length === 0) {
    if (studio)
      return (
        <BpsEmptyState
          className="h-full"
          icon={<WifiOff size={28} strokeWidth={1.8} />}
          title={t("Couldn't load your catalogs")}
          description={t(
            "Harbor couldn't reach the catalog servers. Check the connection and reopen Big Picture.",
          )}
          action={
            <BpsButton tone="primary" autofocus onSelect={() => goBigPictureTab("settings")}>
              {t("Open settings")}
            </BpsButton>
          }
        />
      );
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <h2 className="font-display text-[clamp(20px,3vh,38px)] font-semibold text-ink">
          {t("Couldn't load your catalogs")}
        </h2>
        <p className="max-w-md text-[clamp(13px,1.85vh,21px)] text-ink-muted">
          {t(
            "Harbor couldn't reach the catalog servers. Check the connection and reopen Big Picture.",
          )}
        </p>
      </div>
    );
  }

  // Indices come from position in this list, never from arithmetic: a gap in
  // data-bp-rail-row is what breaks vertical navigation outright.
  const entries: BpRailEntry[] = [];
  // Pushed even when empty, as every other row here, so none of them renumbers the rest.
  const pushOwnRows = (after: string | null, band: BpRailEntry["band"]) => {
    for (const row of ownRows) {
      if (row.after !== after) continue;
      entries.push({
        key: row.key,
        band: row.key === "home-manga" ? "reading" : band,
        node: <BpOwnHomeRow row={row} />,
      });
    }
  };

  const pushChristmas = (after: string | null, band: BpRailEntry["band"]) => {
    if (!christmas || christmas.after !== after) return;
    entries.push({
      key: CHRISTMAS_ROW,
      band,
      node: (
        <BpFeastRow
          title={layout.renamed[CHRISTMAS_ROW] ?? t("Christmas Picks")}
          onSelect={onSelect}
        />
      ),
    });
  };
  const pushAfter = (row: HomeRow, band: BpRailEntry["band"]) => {
    pushOwnRows(row.key, band);
    pushChristmas(row.key, band);
  };

  // Pushed UNCONDITIONALLY, so a hidden row keeps its index (BpCwRow returns null and
  // empty:hidden collapses the wrapper) instead of renumbering every row below it.
  // settings.update is a live context: a synced layout hiding "cw" arrives mid-session,
  // which is exactly the renumber under a live ring that useBpLayoutReflow must survive.
  {
    entries.push({
      key: "cw",
      band: "resume",
      node: (
        <BpCwRow
          items={cw}
          loading={!cwReady && !cwHidden}
          onSelect={onSelect}
          autofocusFirst={seedRow === "cw"}
          lead={{
            rowKey: "cw",
            title: studio ? t("Continue Watching") : t("Jump back in"),
            action: t("Your library"),
            tab: "library",
          }}
        />
      ),
    });
  }

  pushOwnRows(null, "resume");

  entries.push({
    key: "services",
    // Studio's row holds titles, so the hero speaks for the card under the ring.
    band: studio ? "catalog" : "services",
    node: !showServices ? null : studio ? (
      <BpStreamingRow
        services={services}
        onSelect={onSelect}
        onOpen={openService}
        lead={{
          rowKey: "services",
          title: t("Streaming"),
          action: t("See all"),
          tab: "settings",
        }}
      />
    ) : (
      <BpServiceRow
        services={services}
        onOpen={openService}
        lead={{
          rowKey: "services",
          title: t("Your streaming"),
          action: t("Manage"),
          tab: "settings",
        }}
      />
    ),
  });
  pushChristmas(null, "catalog");

  // Pushed unconditionally: BpLiveRow renders nothing without playlists, and the
  // empty wrapper collapses via empty:hidden, so rail indices stay contiguous
  // without bp-home having to duplicate the playlist fetch to predict it.
  entries.push({
    key: "live",
    band: "live",
    node: (
      <BpLiveRow
        autofocusFirst={seedRow === "live"}
        lead={{
          rowKey: "live",
          title: t("Guide"),
          action: t("Live TV"),
          tab: "live",
        }}
      />
    ),
  });

  // Desktop home.tsx draws the first catalog row as a numbered Top 10 unless
  // Home is in classic mode, titled "Top 10 …" when its name has no "top".
  const topFirst = settings.homeMode !== "classic" && (rows[0]?.metas.length ?? 0) >= 10;
  head.forEach((row, i) => {
    const top = topFirst && i === 0;
    const title = !top
      ? row.name
      : row.name.toLowerCase().includes("top")
        ? t(row.name)
        : t("Top 10 {name}", { name: t(row.name) });
    entries.push({
      key: row.key,
      band: "catalog",
      node: (
        <BpRow
          title={title}
          metas={row.metas}
          row={row}
          shape={top ? "rank" : bpRowShape(row, numerals)}
          onSelect={onSelect}
          autofocusFirst={seedRow === "catalog" && i === 0}
          lead={catalogLead(row)}
          mix={studio ? bpRowMix(row.key) : undefined}
        />
      ),
    });
    pushAfter(row, "catalog");
  });

  entries.push({
    key: "collections",
    band: "collections",
    node: showCollections ? (
      <BpCollectionsRow
        onOpen={openCollection}
        lead={{
          rowKey: "collections",
          title: t("Collections"),
          action: t("View all"),
          tab: "collections",
        }}
      />
    ) : null,
  });

  for (const row of tail) {
    entries.push({
      key: row.key,
      band: "more",
      node: (
        <BpRow
          title={row.name}
          metas={row.metas}
          row={row}
          shape={bpRowShape(row, numerals)}
          onSelect={onSelect}
          lead={catalogLead(row)}
          mix={studio ? bpRowMix(row.key) : undefined}
        />
      ),
    });
    pushAfter(row, "more");
  }
  for (const row of rows.slice(VISIBLE_ROWS)) pushAfter(row, "more");

  return (
    <div ref={pageRef} className="relative flex h-full flex-col">
      {/* The attributes stay on this wrapper rather than on the spotlight, so
          bp-tokens sizes the hero from outside and nothing in the rail's own
          parent chain is touched. */}
      <div
        data-bp-home-hero
        data-bp-hero-mode={bpHeroMode(railShift)}
        className="relative z-20 shrink-0 pt-[var(--bp-page-top)]"
      >
        <div className="relative">
          <div
            className={`motion-reduce:transition-none ${
              identityUp
                ? "opacity-0 transition-opacity duration-[180ms] ease-[var(--bp-ease-in)]"
                : "opacity-100 transition-opacity duration-[300ms] delay-[140ms] ease-[var(--bp-ease)]"
            }`}
          >
            <BpSpotlight phase={phase} />
          </div>
          <BpBandIdentity band={band} art={bandArt} up={identityUp} />
        </div>
      </div>
      <BpRail railRef={railRef} entries={entries} activeRow={activeRow} railShift={railShift} />
    </div>
  );
}
