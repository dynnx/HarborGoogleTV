import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getLeaveConfirm, subscribeLeaveConfirm } from "@/lib/player/leave-confirm";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "../bp-back";
import { ensureBigPictureTokens } from "../bp-tokens";
import { useBpStudio } from "../studio";
import { currentBpFocus, setBpFocus, type BpDir } from "../use-bp-focus";

const DIRS: Record<string, BpDir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

export type PlayerDialogAction = { key: string; label: string; run: () => void };

/** The leave question and the loading screen sit above this one and answer first. */
function outranked(): boolean {
  return (
    getLeaveConfirm().open || document.querySelector("[data-bp-connect][data-bp-overlay]") !== null
  );
}

/**
 * A question over the video. The player's own surfaces live outside the shell,
 * so like BpLeaveConfirm this carries its root, its tokens and its keys.
 */
export function PlayerDialog({
  label,
  actions,
  onBack,
  children,
}: {
  label: string;
  actions: PlayerDialogAction[];
  onBack: () => void;
  children: ReactNode;
}) {
  const studio = useBpStudio();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useLayoutEffect(() => ensureBigPictureTokens(), []);

  const seed = () => {
    const root = rootRef.current;
    if (!root || outranked() || currentBpFocus(root)?.isConnected) return;
    const first = root.querySelector<HTMLElement>("[data-bp-focusable]");
    if (first) setBpFocus(first, { silent: true });
  };

  // A button can go away while it holds the ring, as "Starting in 5" does.
  const keys = actions.map((a) => a.key).join();
  useEffect(seed, [keys]);
  useEffect(() => subscribeLeaveConfirm(() => window.setTimeout(seed, 0)), []);

  useEffect(
    () =>
      pushBpBack(() => {
        if (outranked()) return false;
        backRef.current();
        return true;
      }),
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (outranked()) return;
      const root = rootRef.current;
      const dir = DIRS[e.key];
      const press = e.key === "Enter" || e.key === " ";
      const back = e.key === "Escape" || e.key === "Backspace";
      if (!root || (!dir && !press && !back)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (back) {
        SFX.close();
        backRef.current();
        return;
      }
      const cells = Array.from(root.querySelectorAll<HTMLElement>("[data-bp-focusable]"));
      const at = cells.findIndex((el) => el.dataset.bpFocus === "true");
      if (press) {
        if (at < 0) return;
        SFX.click();
        cells[at].click();
        return;
      }
      if (dir === "up" || dir === "down") return;
      const rtl = getComputedStyle(root).direction === "rtl";
      const step = (dir === "right") === !rtl ? 1 : -1;
      const next = cells[Math.min(cells.length - 1, Math.max(0, at < 0 ? 0 : at + step))];
      if (next && next !== cells[at]) setBpFocus(next, { dir });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return createPortal(
    <div
      ref={rootRef}
      data-bp-root
      data-bp-studio={studio ? "" : undefined}
      data-bp-overlay="true"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-[945] grid place-items-center px-[var(--bp-gutter)] text-ink"
      style={{ background: "color-mix(in oklab, var(--bp-void) 82%, transparent)" }}
    >
      <div
        data-bp-dialog
        className="flex w-[min(86vw,clamp(520px,54vw,1000px))] flex-col items-center gap-[clamp(14px,2.2vh,32px)] text-center [animation:bp-rise_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
      >
        {children}
        <div className="flex flex-wrap items-center justify-center gap-[clamp(10px,1vw,20px)]">
          {actions.map((a, i) => (
            <button
              key={a.key}
              type="button"
              data-bp-focusable
              data-bp-chip
              data-bp-tone={i === 0 ? undefined : "secondary"}
              data-bp-autofocus={i === 0 ? "true" : undefined}
              onClick={a.run}
              className="bp-solid bp-act [[data-bp-studio]_&]:border-transparent [[data-bp-studio]_&]:h-[clamp(46px,6.4vh,68px)] flex h-[clamp(52px,6.4vh,76px)] shrink-0 items-center rounded-[var(--bp-r-md)] border border-[var(--bp-edge-2)] px-[clamp(22px,2vw,40px)] text-[clamp(16px,2.2vh,24px)] font-semibold text-ink"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
