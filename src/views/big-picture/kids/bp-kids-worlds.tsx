import { useState } from "react";
import { SFX } from "@/lib/sfx";
import { dropUnreleased, dropUnsafeGenres } from "@/views/kids/kids-filter";
import { franchiseFetcher, KIDS_FRANCHISES, type Franchise } from "@/views/kids/kids-franchises";
import { useBpT } from "../bp-i18n";
import type { BpRowGridTarget } from "../bp-row-grid";

export const BP_KIDS_WORLDS_KEY = "kids-worlds";

/** "Pick a world": one tile per family franchise. */
export function BpKidsWorlds({
  tmdbKey,
  onOpen,
}: {
  tmdbKey: string;
  onOpen: (target: BpRowGridTarget) => void;
}) {
  const t = useBpT();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const open = async (world: Franchise) => {
    if (busy) return;
    SFX.click();
    setBusy(world.key);
    setFailed(null);
    const fetch = franchiseFetcher(tmdbKey, world);
    const fetcher = (page: number) => fetch(page).then(dropUnreleased).then(dropUnsafeGenres);
    const metas = await fetcher(1).catch(() => []);
    setBusy(null);
    if (metas.length === 0) {
      setFailed(world.key);
      return;
    }
    onOpen({
      row: {
        key: `kids-world-${world.key}`,
        type: "movie",
        name: world.name,
        metas,
        page: 1,
        hasMore: world.source.kind === "keyword",
        fetcher,
      },
      title: world.name,
      rowKey: BP_KIDS_WORLDS_KEY,
    });
  };

  return (
    <section
      data-bp-row
      data-bp-row-key={BP_KIDS_WORLDS_KEY}
      className="flex flex-col gap-[clamp(8px,1.2vh,16px)]"
    >
      <h2 className="text-[clamp(16px,2.4vh,28px)] font-semibold text-ink">{t("Pick a World")}</h2>
      <div
        data-bp-scroll-x
        className="-mx-[var(--bp-gutter)] -my-[14px] flex gap-[clamp(12px,1.2vw,24px)] overflow-x-auto px-[var(--bp-gutter)] py-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {KIDS_FRANCHISES.map((world) => (
          <button
            key={world.key}
            type="button"
            data-bp-focusable
            data-bp-tile="wide"
            data-bp-restore-key={`kids-world:${world.key}`}
            aria-label={world.name}
            aria-busy={busy === world.key}
            onClick={() => void open(world)}
            className="relative aspect-[16/10] w-[clamp(190px,17vw,330px)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)] text-start"
          >
            <span className={`absolute inset-0 bg-gradient-to-br ${world.grad}`} />
            <img
              src={`/kids/cta/${world.key}.webp`}
              alt=""
              draggable={false}
              loading="lazy"
              decoding="async"
              style={world.drop != null ? { bottom: `-${world.drop}%` } : undefined}
              className="pointer-events-none absolute bottom-0 end-0 h-[122%] w-[80%] object-contain object-bottom"
            />
            <span className="absolute inset-0 bg-gradient-to-r from-black/50 via-black/10 to-transparent" />
            <span className="absolute inset-x-[7%] bottom-[8%] max-w-[56%] font-display text-[clamp(16px,2.3vh,27px)] font-semibold leading-[1.05] text-white">
              {world.name}
              {(busy === world.key || failed === world.key) && (
                <span className="mt-1 block font-sans text-[clamp(11.5px,1.5vh,17px)] font-semibold">
                  {busy === world.key ? t("Opening…") : t("Didn't load. Try again.")}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
