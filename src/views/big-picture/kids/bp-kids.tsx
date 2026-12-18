import { useEffect, useRef } from "react";
import type { Meta } from "@/lib/cinemeta";
import { KIDS_AGES, kidsCap, useKidsAge } from "@/lib/kids-age";
import { bpFocusables, currentBpFocus, setBpFocus } from "../use-bp-focus";
import { useBpPagePhase } from "../bp-catalog-page";
import { seedBpMeta, unpinBpMeta } from "../bp-focus-meta";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BP_PAGE_TOP, BpRail, type BpRailEntry, bpHeroMode } from "../bp-rail";
import { BpRow } from "../bp-row";
import { BpRowGrid, useBpRowGrid } from "../bp-row-grid";
import { BpSpotlight } from "../bp-spotlight";
import { useBpRail } from "../use-bp-rail";
import { useBpStudio } from "../studio";
import { bpRailSignature, useBpLayoutReflow } from "../use-bp-row-layout";
import { BP_KIDS_WORLDS_KEY, BpKidsWorlds } from "./bp-kids-worlds";
import { useBpKids } from "./use-bp-kids";

const WORLDS_AFTER = 2;

export function BpKids({ onSelect }: { onSelect: (meta: Meta) => void }) {
  const t = useBpT();
  const studio = useBpStudio();
  const { age, setAge } = useKidsAge();
  const { rows, state, tmdbKey, retry } = useBpKids(age);
  const grid = useBpRowGrid();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const phase = useBpPagePhase(pageRef);

  const note = tmdbKey
    ? t("Movies rated {rating} and under", { rating: kidsCap(age).movie })
    : t("Family and animated picks only. A TMDB key in Settings adds shows and age ratings.");
  const entries: BpRailEntry[] = rows.map((row, i) => ({
    key: row.key,
    node: (
      <BpRow
        title={t(row.name)}
        metas={row.metas}
        row={row}
        onSelect={onSelect}
        autofocusFirst={i === 0}
      />
    ),
  }));
  if (tmdbKey && rows.length > 0) {
    entries.splice(Math.min(WORLDS_AFTER, entries.length), 0, {
      key: BP_KIDS_WORLDS_KEY,
      node: <BpKidsWorlds tmdbKey={tmdbKey} onOpen={grid.open} />,
    });
  }
  entries.push({
    key: "kids-ages",
    node: (
      <div className="flex flex-col gap-[clamp(10px,1.4vh,18px)] px-[var(--bp-gutter)]">
        <h2 className="text-[clamp(14px,1.9vh,22px)] font-semibold text-ink-muted">{t("Ages")}</h2>
        <BpChipRow>
          {setAge &&
            KIDS_AGES.map((one) => (
              <BpChip
                key={one}
                label={`${one}+`}
                selected={one === age}
                restoreKey={`kids-age:${one}`}
                onSelect={() => setAge(one)}
              />
            ))}
          {!studio && (
            <span className="shrink-0 self-center ps-2 text-[clamp(12px,1.6vh,18px)] text-ink-subtle">
              {note}
            </span>
          )}
        </BpChipRow>
        {studio && (
          <p className="max-w-[60ch] text-[clamp(14.5px,2vh,22px)] leading-[1.45] text-ink-muted">
            {note}
          </p>
        )}
      </div>
    ),
  });

  const signature = bpRailSignature(entries.map((entry) => entry.key));
  const { railRef, activeRow, railShift } = useBpRail(signature);
  useBpLayoutReflow({ railRef, signature, routeKey: "more-kids" });

  const seed = rows[0]?.metas[0];
  useEffect(() => {
    unpinBpMeta();
    seedBpMeta(seed ?? null);
    // Only a different first title reseeds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.id]);

  // Choosing an age empties the rows above the chips; the ring stays on the choice.
  useEffect(() => {
    if (state === "loading" || currentBpFocus(pageRef.current)) return;
    const first = bpFocusables(pageRef.current)[0];
    if (first) setBpFocus(first, { silent: true });
  }, [state]);

  if (grid.target) return <BpRowGrid target={grid.target} onSelect={onSelect} />;

  return (
    <div ref={pageRef} className="relative flex h-full flex-col">
      <div
        data-bp-page-hero
        data-bp-hero-mode={bpHeroMode(railShift)}
        className={`relative z-20 shrink-0 ${BP_PAGE_TOP}`}
      >
        <BpSpotlight phase={phase} />
      </div>
      {rows.length === 0 && (
        <div className="flex items-center gap-5 px-[var(--bp-gutter)] pb-6 text-[clamp(15px,2vh,23px)] text-ink-muted">
          {state === "loading"
            ? t("Finding something good…")
            : setAge
              ? t("Nothing for this age right now. Try another age below.")
              : t("Nothing for this age right now.")}
          {state === "empty" && <BpChip label={t("Try again")} onSelect={retry} />}
        </div>
      )}
      <BpRail railRef={railRef} entries={entries} activeRow={activeRow} railShift={railShift} />
    </div>
  );
}
