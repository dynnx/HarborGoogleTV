import { useState } from "react";
import { Play } from "@/components/icons/play-filled";
import { SFX } from "@/lib/sfx";
import { bpsFocus, useBpStudio } from "./studio";
import type { BpDetailAction } from "./use-bp-detail-actions";

// Height and box are tokens, not literals: these are inline styles and a
// stylesheet cannot reach an inline style, so the non-TV upscale in bp-tokens
// can only raise them through a var. The 607px television keeps the floor.
const PRIMARY_H = "var(--bp-action-h)";
const ICON_BOX = "var(--bp-action-box)";

// Desktop's detail actions (views/detail/library-action-button, share-to-dm):
// a white Play pill, then round ghost buttons, and the keyboard ring from
// index.css (accent inset plus a soft accent halo). Kept here rather than in
// bp-action-style so the queue rail keeps its own treatment.
// box-shadow stays out of the transition list: the ring is the cursor.
const DETAIL_RING =
  "transition-[transform,background-color,color] duration-[var(--bp-dur-fast)] ease-[var(--bp-ease)] data-[bp-focus=true]:[transform:scale(1.04)] data-[bp-focus=true]:shadow-[inset_0_0_0_max(2px,0.3vh)_var(--color-accent),0_0_0_1px_color-mix(in_srgb,var(--color-accent)_45%,transparent)] motion-reduce:data-[bp-focus=true]:[transform:none]";
const PLAY_PILL = "rounded-full bg-[var(--color-ink)] font-semibold text-[var(--color-canvas)]";

export const BP_ACTION_TRACK =
  "flex items-center gap-[8px] overflow-x-auto py-[12px] ps-[12px] pe-[12px] -my-[12px] -ms-[12px] -me-[12px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

export const BP_ACTION_HINT =
  "pt-[10px] text-[12.5px] font-semibold tracking-[0.04em] text-ink-subtle";

// Studio: one white Play pill, grey round buttons beside it, all the same height.
const STUDIO_H = "h-[clamp(44px,6.4vh,68px)]";

function scrollHeroIntoView(el: HTMLElement): void {
  const page = el.closest<HTMLElement>("[data-bp-scroll-y]");
  if (!page || page.scrollTop === 0) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // centerScroll runs synchronously right after focus() and would settle the row
  // just under the top bar, stranding the hero above the viewport.
  requestAnimationFrame(() => {
    page.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });
}

export function BpSecondaryAction({
  action,
  onHint,
  seed,
}: {
  action: BpDetailAction;
  onHint: (label: string) => void;
  seed?: boolean;
}) {
  const Icon = action.icon;
  const studio = useBpStudio();
  if (studio) {
    return (
      <button
        {...bpsFocus({ onSelect: action.onPress, autofocus: seed })}
        data-bps="pill"
        aria-label={action.label}
        aria-pressed={action.active}
        onFocus={() => onHint(action.label)}
        className={`grid ${STUDIO_H} w-[clamp(44px,6.4vh,68px)] shrink-0 place-items-center rounded-full ${
          action.active ? "bg-ink text-canvas" : "bg-raised text-ink"
        }`}
      >
        {action.badge ? (
          <span className="text-[clamp(14.5px,2.05vh,22px)] font-semibold leading-none tabular-nums">
            {action.badge}
          </span>
        ) : action.logo ? (
          <img
            src={action.logo}
            alt=""
            className="h-[clamp(20px,2.8vh,30px)] w-[clamp(20px,2.8vh,30px)] rounded-[4px] object-contain"
          />
        ) : (
          <Icon
            className="h-[clamp(20px,2.8vh,30px)] w-[clamp(20px,2.8vh,30px)]"
            strokeWidth={action.filled ? 0 : 2}
            fill={action.filled ? "currentColor" : "none"}
          />
        )}
      </button>
    );
  }
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-action-icon
      data-bp-autofocus={seed ? "true" : undefined}
      aria-label={action.label}
      onFocus={() => onHint(action.label)}
      onClick={() => {
        SFX.click();
        action.onPress();
      }}
      style={{ width: ICON_BOX, height: ICON_BOX }}
      className={`flex shrink-0 items-center justify-center rounded-full text-ink ${
        action.active
          ? "bg-[var(--bp-on)]"
          : "bg-transparent data-[bp-focus=true]:bg-[var(--color-ink)]/10"
      } ${DETAIL_RING}`}
    >
      {action.badge ? (
        <span className="text-[13.4px] font-bold leading-none tabular-nums">{action.badge}</span>
      ) : action.logo ? (
        <img src={action.logo} alt="" className="h-[20px] w-[20px] rounded-[4px] object-contain" />
      ) : (
        <Icon
          size={20}
          strokeWidth={action.filled ? 0 : 2.1}
          fill={action.filled ? "currentColor" : "none"}
        />
      )}
    </button>
  );
}

export function BpDetailActions({
  playLabel,
  onPlay,
  actions,
  progress,
  trailing,
}: {
  playLabel: string;
  onPlay: () => void;
  actions: BpDetailAction[];
  progress: number;
  /**
   * A cell that belongs beside the actions rather than under them. The synopsis
   * toggle is the one that matters: rendered as its own row below this one it
   * intercepted every Down out of Play, because Play is not in a rail row and
   * vertical falls to spatial ranking from here.
   */
  trailing?: BpDetailAction;
}) {
  // The key, not the label: pressing a button can rename it ("Favorited").
  const [hintKey, setHintKey] = useState("");
  const hint = [...actions, ...(trailing ? [trailing] : [])].find((a) => a.key === hintKey)?.label;
  const studio = useBpStudio();
  const started = progress > 0.01 && progress < 0.97;

  return (
    <section
      data-bp-row
      onFocus={(e) => scrollHeroIntoView(e.currentTarget)}
      // The line names the icon under the ring, so it has to go out with the
      // ring. Down into the episodes left the last icon's label sitting under
      // the hero describing a control the viewer had already left.
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHintKey("");
      }}
      style={{ containIntrinsicSize: "auto 90px" }}
    >
      <div data-bp-scroll-x className={BP_ACTION_TRACK}>
        {studio ? (
          <button
            {...bpsFocus({ onSelect: onPlay, autofocus: true })}
            data-bps="pill"
            onFocus={() => setHintKey("")}
            className={`relative flex ${STUDIO_H} shrink-0 items-center gap-[clamp(8px,0.7vw,14px)] overflow-hidden whitespace-nowrap rounded-full bg-ink px-[clamp(22px,2vw,40px)] text-[clamp(15px,2.1vh,23px)] font-semibold text-canvas`}
          >
            <Play className="h-[1em] w-[1em] fill-current" strokeWidth={0} />
            {playLabel}
            {started && (
              <span className="absolute inset-x-[clamp(22px,2vw,40px)] bottom-[7px] h-[3px] overflow-hidden rounded-full bg-canvas/25">
                <span
                  className="block h-full bg-canvas"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            data-bp-focusable
            data-bp-autofocus="true"
            data-bp-action-primary
            onFocus={() => setHintKey("")}
            onClick={() => {
              SFX.click();
              onPlay();
            }}
            style={{ height: PRIMARY_H }}
            className={`relative flex shrink-0 items-center gap-[7px] overflow-hidden px-[clamp(18px,1.6vw,28px)] text-[clamp(13.4px,1.9vh,20px)] ${PLAY_PILL} ${DETAIL_RING}`}
          >
            <Play size={14} className="fill-current" strokeWidth={0} />
            {playLabel}
            {started && (
              <span className="absolute inset-x-[17px] bottom-[7px] h-[3px] rounded-full bg-[var(--color-canvas)]/25">
                <span
                  className="block h-full rounded-full bg-[var(--color-accent)]"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </span>
            )}
          </button>
        )}

        <div
          className={`flex shrink-0 items-center ${studio ? "gap-[clamp(10px,0.8vw,16px)] ps-[4px]" : "gap-[8px]"}`}
        >
          {actions.map((a) => (
            <BpSecondaryAction key={a.key} action={a} onHint={() => setHintKey(a.key)} />
          ))}
          {trailing && (
            <BpSecondaryAction action={trailing} onHint={() => setHintKey(trailing.key)} />
          )}
        </div>
      </div>

      <p
        data-bp-action-hint={studio ? undefined : true}
        className={
          studio
            ? "pt-[clamp(8px,1.2vh,14px)] text-[clamp(13.5px,1.85vh,20px)] font-medium text-ink-muted"
            : BP_ACTION_HINT
        }
      >
        {hint || " "}
      </p>
    </section>
  );
}
