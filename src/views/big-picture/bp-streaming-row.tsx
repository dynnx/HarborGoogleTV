import { memo, useEffect, useRef, useState } from "react";
import type { Meta } from "@/lib/cinemeta";
import { CATALOG_REQUEST_TIMEOUT_MS, withTimeout } from "@/lib/progressive-rows";
import { CATEGORIES, fetchCategoryBatch } from "@/lib/providers/service-catalog";
import { SERVICES, providerIdsFor } from "@/lib/providers/streaming";
import { SFX } from "@/lib/sfx";
import { useSettings, type StreamingService } from "@/lib/settings";
import { onBpCardVisible } from "./bp-card-visible";
import { publishBpMeta } from "./bp-focus-meta";
import { bpStreamingTab } from "./bp-home-mix";
import { useBpT } from "./bp-i18n";
import { BP_WIDE_SIZE, BpLogoCard } from "./bp-mix-cards";
import { BpRowHeader, type BpRowLead } from "./bp-row-header";
import { sameBpRowProps } from "./bp-row-same";
import { bpMixTitles } from "./use-bp-service-rows";

const CARDS = 14;
const KEEP_MS = 30 * 60_000;
// Long enough that a walk along the tabs asks only for the service it stops on.
const SETTLE_MS = 220;
const NO_METAS: Meta[] = [];

const popular = new Map<string, { at: number; metas: Meta[] }>();
let lastTab: StreamingService | null = null;

function keptTitles(key: string): Meta[] | undefined {
  const entry = popular.get(key);
  return entry && Date.now() - entry.at < KEEP_MS ? entry.metas : undefined;
}

async function loadTitles(
  key: string,
  service: StreamingService,
  tmdbKey: string,
  region: string,
): Promise<Meta[]> {
  const ids = providerIdsFor(SERVICES[service]);
  const batch = await withTimeout(
    fetchCategoryBatch(tmdbKey, ids, region, CATEGORIES[0], 0, 1),
    CATALOG_REQUEST_TIMEOUT_MS,
  );
  const metas = bpMixTitles(batch.movies, batch.series).slice(0, CARDS);
  if (metas.length > 0) popular.set(key, { at: Date.now(), metas });
  return metas;
}

/** What is popular on a service, asked for once the row is on screen. Null while it loads. */
function useServiceTitles(service: StreamingService | null, near: boolean): Meta[] | null {
  const { settings } = useSettings();
  const { tmdbKey, region } = settings;
  const key = `${service}:${region}`;
  const [loaded, setLoaded] = useState<{ key: string; metas: Meta[] }>();
  const kept = keptTitles(key);

  useEffect(() => {
    if (!service || !near || keptTitles(key)) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      loadTitles(key, service, tmdbKey, region)
        .catch(() => NO_METAS)
        .then((metas) => {
          if (alive) setLoaded({ key, metas });
        });
    }, SETTLE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [key, service, near, tmdbKey, region]);

  return kept ?? (loaded?.key === key ? loaded.metas : null);
}

// Tabs that do not fit scroll, and fade out at both ends instead of being cut through.
const TABS_EDGE =
  "linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent)";
// Behind the heading line: the page's picture can be at its brightest right there.
const LINE_SHADE = "linear-gradient(to bottom, transparent, black 34%, black 66%, transparent)";

function Tabs({
  services,
  value,
  label,
  onPick,
  onOpen,
}: {
  services: StreamingService[];
  value: StreamingService;
  label: string;
  onPick: (service: StreamingService) => void;
  onOpen: (service: StreamingService) => void;
}) {
  return (
    // A row of its own inside the Streaming row, so Left and Right stay on the tabs. The
    // negative margin keeps the heading line as high as every other row's.
    <div
      data-bp-row
      data-bp-row-key="services-tabs"
      data-bp-row-tab="settings"
      className="-my-[10px] min-w-0"
      style={{
        paddingInline: 0,
        marginInline: "0 clamp(10px, 1vw, 20px)",
        contentVisibility: "visible",
      }}
    >
      <div
        role="tablist"
        aria-label={label}
        data-bp-scroll-x
        data-bp-head-tabs
        className="flex items-center gap-[clamp(2px,0.2vw,4px)] overflow-x-auto px-[14px] py-[4px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: TABS_EDGE, maskImage: TABS_EDGE }}
      >
        {services.map((service) => {
          const on = service === value;
          return (
            <button
              key={service}
              type="button"
              role="tab"
              aria-selected={on}
              data-bp-focusable
              data-bps="tab"
              data-bp-restore-key={`bp-lead:tab:${service}`}
              onFocus={() => onPick(service)}
              onClick={() => {
                SFX.click();
                onOpen(service);
              }}
              className={`relative flex h-[clamp(36px,5vh,56px)] shrink-0 items-center whitespace-nowrap rounded-[8px] px-[clamp(8px,0.75vw,14px)] text-[clamp(15px,2.15vh,24px)] font-medium ${
                on ? "text-ink" : "text-ink-muted"
              }`}
            >
              {SERVICES[service].name}
              {on && (
                <span
                  aria-hidden
                  data-bps-line
                  className="absolute inset-x-[clamp(8px,0.75vw,14px)] bottom-[3px] h-[2px] rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BpStreamingRowBody({
  services,
  onSelect,
  onOpen,
  lead,
}: {
  services: StreamingService[];
  onSelect: (meta: Meta) => void;
  onOpen: (service: StreamingService) => void;
  lead: BpRowLead;
}) {
  const t = useBpT();
  const rowRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [picked, setPicked] = useState(lastTab);
  const [near, setNear] = useState(false);
  const service = bpStreamingTab(services, picked);
  const metas = useServiceTitles(service, near);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    return onBpCardVisible(row, () => setNear(true));
  }, []);

  useEffect(() => {
    trackRef.current?.scrollTo({ left: 0 });
  }, [service]);

  // The page's picture follows the tab: the first title of the service the remote is on.
  const first = metas?.[0];
  useEffect(() => {
    const at = document.activeElement;
    if (first && at?.closest("[data-bp-head-tabs]") && rowRef.current?.contains(at)) {
      publishBpMeta(first);
    }
  }, [first]);

  if (!service) return null;

  const pick = (next: StreamingService) => {
    lastTab = next;
    setPicked(next);
  };

  return (
    <section
      ref={rowRef}
      data-bp-row
      data-bp-row-key={lead.rowKey}
      data-bp-row-tab={lead.tab}
      data-bp-head-wait={metas ? undefined : "true"}
      aria-label={lead.title}
      className="relative"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[clamp(52px,8.4vh,92px)] bg-[var(--bp-void)] opacity-70"
        style={{ WebkitMaskImage: LINE_SHADE, maskImage: LINE_SHADE }}
      />
      <div className="relative">
        <BpRowHeader title={lead.title} lead={{ ...lead, open: () => onOpen(service) }}>
          <Tabs
            services={services}
            value={service}
            label={lead.title}
            onPick={pick}
            onOpen={onOpen}
          />
        </BpRowHeader>
      </div>
      <div
        ref={trackRef}
        data-bp-scroll-x
        aria-busy={!metas}
        className="flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pt-[clamp(12px,1.5vh,24px)] pb-[60px] -mb-[38px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {!metas &&
          [0, 1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="shrink-0 rounded-[var(--bp-r-md)] bg-[var(--bp-panel)]"
              style={BP_WIDE_SIZE}
            />
          ))}
        {metas?.map((meta, i) => (
          <BpLogoCard key={meta.id} meta={meta} index={i} onSelect={onSelect} />
        ))}
        {metas?.length === 0 && (
          <p
            className="flex items-center text-[clamp(15px,2.15vh,24px)] text-ink-muted"
            style={{ height: BP_WIDE_SIZE.height }}
          >
            {t("Nothing to show here right now.")}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Studio's one Streaming row: the services the person has on as text tabs beside the heading,
 * and what is popular on the chosen one under them. The remote goes up from the cards to the
 * chosen tab, Left and Right change the service, and Down comes back to the cards.
 */
export const BpStreamingRow = memo(BpStreamingRowBody, sameBpRowProps);
