import { useState, type ReactNode } from "react";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { BpArt } from "../bp-art-img";
import { BpsProgress } from "./bps-bits";
import { BpsButtonRow } from "./bps-buttons";

/** The title of a page, a grey line under it, and tabs or buttons at the end. */
export function BpsPageHeader({
  title,
  subtitle,
  action,
  className = "",
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`flex shrink-0 items-end gap-[clamp(16px,2vw,40px)] ${className}`}>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-[clamp(26px,4vh,46px)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-[4px] truncate text-[clamp(14px,2vh,22px)] leading-[1.4] text-ink-muted">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex shrink-0 items-center gap-[12px]">{action}</div>}
    </header>
  );
}

/** The big picture at the top of a page, with the title, facts, a short text and buttons over it. */
export function BpsHero({
  title,
  image,
  logo,
  meta,
  description,
  actions,
  progress,
  progressLabel,
  height = "clamp(300px, 52vh, 560px)",
  className = "",
}: {
  title: string;
  image?: string | null;
  logo?: string | null;
  meta?: ReactNode;
  description?: ReactNode;
  /** BpsButton and BpsIconButton. */
  actions?: ReactNode;
  /** 0 to 1. */
  progress?: number;
  progressLabel?: ReactNode;
  height?: string;
  className?: string;
}) {
  const src = useProxiedImageSrc(image ?? undefined);
  const mark = useProxiedImageSrc(logo ?? undefined);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [badMark, setBadMark] = useState<string | null>(null);
  return (
    <section
      className={`relative flex shrink-0 flex-col justify-end overflow-hidden ${className}`}
      style={{ height }}
    >
      <BpArt
        src={src}
        onLoad={() => setLoaded(src ?? null)}
        className={`object-cover object-top transition-opacity duration-[var(--bp-dur-slow)] ${
          loaded === src ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden
        className="absolute inset-0"
        style={{ background: "var(--bp-scrim-side)" }}
      />
      <div aria-hidden className="absolute inset-0" style={{ background: "var(--bp-scrim-up)" }} />
      <div className="relative flex flex-col items-start gap-[clamp(8px,1.4vh,16px)] px-[var(--bp-gutter)] pb-[clamp(16px,3vh,40px)]">
        {mark && badMark !== mark ? (
          <img
            src={mark}
            alt={title}
            onError={() => setBadMark(mark)}
            className="max-h-[clamp(64px,13vh,140px)] max-w-[min(38vw,460px)] object-contain object-left-bottom rtl:object-right-bottom"
          />
        ) : (
          <h1 className="line-clamp-2 max-w-[60vw] font-display text-[clamp(32px,5.6vh,64px)] font-semibold leading-[1.08] tracking-[-0.02em] text-ink">
            {title}
          </h1>
        )}
        {meta && (
          <div className="flex items-center gap-[10px] text-[clamp(14px,2vh,22px)] font-medium text-ink-muted">
            {meta}
          </div>
        )}
        {description && (
          <p className="line-clamp-3 max-w-[min(52vw,760px)] text-[clamp(14.5px,2.05vh,22px)] leading-[1.5] text-ink-muted">
            {description}
          </p>
        )}
        {progress != null && progress > 0 && (
          <div className="flex items-center gap-[12px] text-[clamp(13px,1.85vh,20px)] text-ink-muted">
            <BpsProgress value={progress} className="w-[clamp(180px,18vw,320px)] rounded-full" />
            {progressLabel}
          </div>
        )}
        {actions && (
          <div className="mt-[4px]">
            <BpsButtonRow>{actions}</BpsButtonRow>
          </div>
        )}
      </div>
    </section>
  );
}

/** Centred "nothing here" block. Always pass an action, so the remote has somewhere to land. */
export function BpsEmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-[40vh] flex-1 flex-col items-center justify-center px-[var(--bp-gutter)] text-center ${className}`}
    >
      {icon && (
        <span className="mb-[clamp(12px,2vh,24px)] grid h-[clamp(48px,7.4vh,80px)] w-[clamp(48px,7.4vh,80px)] place-items-center rounded-[12px] bg-raised text-ink-muted">
          {icon}
        </span>
      )}
      <h2 className="text-[clamp(18px,2.7vh,30px)] font-semibold leading-[1.3] text-ink">
        {title}
      </h2>
      {description && (
        <p className="mt-[6px] max-w-[46ch] text-[clamp(14.5px,2.05vh,22px)] leading-[1.5] text-ink-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-[clamp(18px,2.8vh,32px)] flex gap-[12px]">{action}</div>}
    </div>
  );
}
