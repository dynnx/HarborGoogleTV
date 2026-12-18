// Studio class strings shared by the player's panels. Resting fills stay in
// classes so the chip focus rule in bp-tokens can still override them.

export const S_SCRIM =
  "absolute inset-0 flex items-center justify-center bg-black/60 p-[clamp(14px,2.4vh,40px)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]";
export const S_CARD =
  "flex flex-col overflow-hidden rounded-[var(--bps-r-dialog)] bg-elevated [animation:bp-rise_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]";
export const S_TITLE =
  "text-[clamp(21px,3.1vh,34px)] font-semibold leading-[1.25] tracking-[-0.01em] text-ink";
export const S_TEXT = "text-[clamp(14px,1.95vh,21px)] leading-[1.45] text-ink-muted";
export const S_LABEL = "shrink-0 text-[clamp(14px,1.95vh,21px)] font-medium text-ink-muted";
export const S_PILL =
  "flex h-[clamp(44px,5.6vh,62px)] shrink-0 items-center justify-center gap-[clamp(7px,0.7vw,13px)] whitespace-nowrap rounded-full px-[clamp(18px,1.6vw,32px)] text-[clamp(14.5px,2vh,22px)]";
export const S_PILL_MAIN = `${S_PILL} bg-ink font-semibold text-canvas`;
export const S_PILL_QUIET = `${S_PILL} bg-raised font-medium text-ink`;
export const S_ROW =
  "group flex min-w-0 items-center gap-[clamp(13px,1.2vw,22px)] rounded-[var(--bp-r-md)] bg-[var(--bp-glass)] px-[clamp(14px,1.2vw,22px)] py-[clamp(9px,1.2vh,16px)] text-start text-ink";
/** The icon in front of a row. It takes the colour of the row, so it follows focus. */
export const S_ROW_ICON =
  "flex h-[clamp(30px,3.8vh,42px)] w-[clamp(30px,3.8vh,42px)] shrink-0 items-center justify-center";
