import { HarborMark } from "@/components/icons/harbor-mark";

/**
 * The mark, taken apart so the setup flow can build it one confirmed step at a
 * time: three level slices of components/icons/harbor-mark.tsx, from the foot
 * up. Slices rather than its own shapes, so it works with whatever logo
 * brand/apply-icon.sh put there.
 */
type Part = "hull" | "jib" | "sail";

/** Earned order, from the foot up. */
const BUILD_ORDER: readonly Part[] = ["hull", "jib", "sail"];
const PAINT_ORDER: readonly Part[] = ["jib", "sail", "hull"];

export const BOAT_PARTS = BUILD_ORDER.length;

/** Each slice reaches half a percent into the next, so no line shows between them. */
const SLICE_OF: Record<Part, string> = {
  hull: "inset(66% 0 0 0)",
  jib: "inset(33% 0 33.5% 0)",
  sail: "inset(0 0 66.5% 0)",
};
const HOIST_OF: Record<Part, string> = {
  hull: "setup-hoist-hull",
  jib: "setup-hoist-jib",
  sail: "setup-hoist-sail",
};
const LAG = ["", "setup-lag-1", "setup-lag-2"];

/** How much of the boat a run of steps is worth, so a one-step queue still
    finishes with a whole boat and a skipped step never fakes one. */
export function boatBuilt(confirmed: number, total: number): number {
  if (total <= 0 || confirmed <= 0) return 0;
  return Math.min(BOAT_PARTS, Math.ceil((BOAT_PARTS * confirmed) / total));
}

export function SetupBoat({
  built,
  animate = "none",
  ghost,
  className,
}: {
  built: number;
  animate?: "none" | "latest" | "all";
  /** Draws the parts not yet earned at a whisper, so the shape the viewer is
      filling in is visible from the first screen and each hoist lands into
      something. Off at the finish, where a missing sail would only nag. */
  ghost?: boolean;
  className?: string;
}) {
  return (
    <span className={`setup-boat ${className ?? ""}`} aria-hidden>
      {PAINT_ORDER.map((part) => {
        const step = BUILD_ORDER.indexOf(part);
        const earned = step < built;
        if (!earned && !ghost) return null;
        const hoist = !earned
          ? "opacity-[0.11]"
          : animate === "all"
            ? `${HOIST_OF[part]} ${LAG[step]}`
            : animate === "latest" && step === built - 1
              ? HOIST_OF[part]
              : "";
        return (
          <span
            key={part}
            className={`setup-boat-part ${hoist}`}
            style={{ clipPath: SLICE_OF[part] }}
          >
            <HarborMark className="block h-full w-full" />
          </span>
        );
      })}
    </span>
  );
}
