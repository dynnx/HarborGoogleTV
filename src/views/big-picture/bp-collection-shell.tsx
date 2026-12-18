import type { ReactNode } from "react";
import { Film } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import { BP_TILE_BOX, bpBoxCss, bpCardArt, bpHeroArt } from "./bp-art";
import { BpArt } from "./bp-art-img";
import { BP_POSTER_COLUMNS, BpGrid, BpGridScroller } from "./bp-grid";
import { BpsEmptyState, BpsSkeleton, useBpStudio } from "./studio";

const SCRIM =
  "linear-gradient(to bottom, color-mix(in oklab, var(--bp-void) 55%, transparent) 0%, color-mix(in oklab, var(--bp-void) 88%, transparent) 58%, var(--bp-void) 100%)";

const COVER = "clamp(112px, 19vh, 208px)";
const STUDIO_COLUMNS = `repeat(auto-fill, minmax(${bpBoxCss(BP_TILE_BOX.poster)}, 1fr))`;
const STUDIO_GAP = "clamp(22px, 3.4vh, 38px) var(--bp-track-gap)";

/** A square cover from the first four posters, or one poster while there are fewer. */
function BpCollectionCover({
  parts,
  poster,
  loading,
}: {
  parts: readonly Meta[];
  poster?: string | null;
  loading?: boolean;
}) {
  const covers = parts.filter((m) => m.poster).slice(0, 4);
  const square = { width: COVER, height: COVER };
  const box = "relative shrink-0 overflow-hidden rounded-[var(--bp-r-lg)]";
  if (covers.length === 4) {
    return (
      <div className={`${box} grid grid-cols-2 grid-rows-2 gap-px`} style={square}>
        {covers.map((m, i) => (
          <span key={`${m.id}-${i}`} className="relative overflow-hidden bg-elevated">
            <BpArt src={bpCardArt(m.poster, 104)} className="object-cover" />
          </span>
        ))}
      </div>
    );
  }
  if (loading) return <BpsSkeleton className="shrink-0" style={square} />;
  const one = poster ?? covers[0]?.poster;
  if (one) {
    return (
      <div className={`${box} bg-elevated`} style={{ height: COVER, aspectRatio: "2 / 3" }}>
        <BpArt src={bpCardArt(one, 139)} className="object-cover" />
      </div>
    );
  }
  return (
    <div className={`${box} grid place-items-center bg-elevated text-ink-muted`} style={square}>
      <Film size={34} strokeWidth={1.6} aria-hidden />
    </div>
  );
}

/** The Studio head of a collection: cover, name, facts, a short text and the buttons. */
export function BpCollectionHead({
  kind,
  title,
  facts,
  overview,
  parts,
  poster,
  loading,
  actions,
}: {
  kind: string;
  title: string;
  facts?: string;
  overview?: string | null;
  parts: readonly Meta[];
  poster?: string | null;
  loading?: boolean;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-w-0 flex-1 items-end gap-[clamp(20px,2vw,40px)]">
      <BpCollectionCover parts={parts} poster={poster} loading={loading} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[clamp(13px,1.85vh,20px)] font-medium text-ink-muted">
          {kind}
        </span>
        <h1 className="truncate font-display text-[clamp(28px,4.6vh,52px)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {facts && (
          <p className="truncate text-[clamp(14px,2vh,22px)] tabular-nums leading-[1.4] text-ink-muted">
            {facts}
          </p>
        )}
        {overview && (
          <p className="mt-[4px] line-clamp-2 max-w-[78ch] text-[clamp(14px,1.95vh,21px)] leading-[1.45] text-ink-muted">
            {overview}
          </p>
        )}
        {actions && <div className="mt-[clamp(10px,1.6vh,18px)]">{actions}</div>}
      </div>
    </header>
  );
}

export function BpCollectionShell({
  backdrop,
  header,
  children,
}: {
  backdrop: string | null;
  header: ReactNode;
  children: ReactNode;
}) {
  const studio = useBpStudio();
  if (studio) {
    return (
      <div className="flex h-full flex-col gap-[clamp(12px,2vh,24px)] bg-canvas px-[var(--bp-gutter)] pt-[var(--bp-page-top)]">
        <div className="flex shrink-0">{header}</div>
        <BpGridScroller>{children}</BpGridScroller>
      </div>
    );
  }
  return (
    <div className="relative flex h-full flex-col gap-[clamp(11px,1.4vh,22px)] px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[var(--bp-page-top)]">
      {backdrop && (
        <img
          aria-hidden
          src={bpHeroArt(backdrop)}
          alt=""
          decoding="async"
          onLoad={(e) => e.currentTarget.setAttribute("data-on", "true")}
          className="pointer-events-none absolute inset-x-0 top-0 h-[46vh] w-full object-cover opacity-0 transition-opacity duration-[var(--bp-dur-slow)] data-[on=true]:opacity-[0.22]"
        />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: SCRIM }}
      />

      <div className="relative flex shrink-0 items-end gap-[clamp(12px,1.4vw,28px)] [animation:bp-rise_var(--bp-dur-slow)_var(--bp-ease)_both] motion-reduce:[animation:none]">
        {header}
      </div>

      <BpGridScroller>{children}</BpGridScroller>
    </div>
  );
}

export function BpCollectionGrid({ children }: { children: ReactNode }) {
  const studio = useBpStudio();
  if (studio) {
    return (
      <BpGrid columns={STUDIO_COLUMNS} gap={STUDIO_GAP}>
        {children}
      </BpGrid>
    );
  }
  return <BpGrid columns={BP_POSTER_COLUMNS}>{children}</BpGrid>;
}

// Twelve quiet plates. Twelve animate-pulse plates was twelve group opacities
// strictly between 0 and 1, so twelve live render surfaces against a cliff that
// saturates at eight.
export function BpCollectionSkeleton() {
  const studio = useBpStudio();
  return (
    <div aria-hidden>
      <BpCollectionGrid>
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            data-bp-plate
            className={studio ? "rounded-[var(--bp-r-md)]" : "rounded-sm bg-[var(--bp-panel)]"}
            style={{
              aspectRatio: "2 / 3",
              width: studio ? bpBoxCss(BP_TILE_BOX.poster) : undefined,
            }}
          />
        ))}
      </BpCollectionGrid>
    </div>
  );
}

export function BpCollectionEmpty({ text, action }: { text: string; action?: ReactNode }) {
  const studio = useBpStudio();
  if (studio) {
    return (
      <BpsEmptyState
        icon={<Film size={28} strokeWidth={1.8} aria-hidden />}
        title={text}
        action={action}
      />
    );
  }
  return (
    <div className="flex h-full min-h-[30vh] items-center justify-center px-6 text-center">
      <p className="max-w-[46ch] text-[clamp(13.5px,1.95vh,22px)] font-medium text-ink-subtle">
        {text}
      </p>
    </div>
  );
}
