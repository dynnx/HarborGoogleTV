import { Check, AlertCircle } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useActiveKid } from "@/lib/profiles";
import { useBpStudio } from "@/views/big-picture/studio/use-bp-studio";

type Variant = "check" | "stalled" | "failed";

export function StreamCheckPill({
  variant,
  visible,
  onDismiss,
  onPickAnother,
  compact,
  live,
  unplayable,
}: {
  variant: Variant;
  visible: boolean;
  onDismiss: () => void;
  onPickAnother: () => void;
  compact?: boolean;
  live?: boolean;
  /** The device has no decoder for this video; loading again cannot help. */
  unplayable?: boolean;
}) {
  const t = useT();
  const kid = useActiveKid();
  const studio = useBpStudio();
  if (!visible || kid) return null;

  const copy = live
    ? variant === "check"
      ? {
          title: t("Is the channel playing right?"),
          sub: t("Wrong channel or source?"),
          icon: Check,
          accent: "rgba(255,255,255,0.85)",
        }
      : variant === "stalled"
        ? {
            title: t("Channel is taking a while"),
            sub: t("This source is slow. Try another."),
            icon: AlertCircle,
            accent: "#f59e0b",
          }
        : {
            title: t("Channel won't load"),
            sub: t("Try another source."),
            icon: AlertCircle,
            accent: "#ef4444",
          }
    : variant === "check"
      ? {
          title: t("Does this stream look right?"),
          sub: t("Wrong episode or quality?"),
          icon: Check,
          accent: "rgba(255,255,255,0.85)",
        }
      : variant === "stalled"
        ? {
            title: t("Stream is taking a while"),
            sub: t("Probably not cached. Pick another?"),
            icon: AlertCircle,
            accent: "#f59e0b",
          }
        : {
            title: t("Stream failed to load"),
            sub: unplayable
              ? t("This device can't play this video format. Try a 1080p source.")
              : t("Try a different source."),
            icon: AlertCircle,
            accent: "#ef4444",
          };

  const Icon = copy.icon;
  const place = compact ? "top-2" : "top-7";

  if (studio) {
    return (
      <div
        className={`pointer-events-auto absolute left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-elevated py-2 ps-5 pe-2 animate-in fade-in duration-200 motion-reduce:animate-none ${place}`}
        role="status"
      >
        {variant !== "check" && (
          <Icon
            size={18}
            strokeWidth={2}
            className={`shrink-0 ${variant === "failed" ? "text-danger" : "text-ink-muted"}`}
          />
        )}
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-[14px] font-medium text-ink">{copy.title}</span>
          <span className="text-[12.5px] text-ink-muted">{copy.sub}</span>
        </div>
        <div className="flex items-center gap-1.5 ps-2">
          <button
            onClick={onDismiss}
            className="flex h-8 items-center rounded-full px-3 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink"
            aria-label={t("Dismiss")}
          >
            {variant === "check" ? t("Looks good") : t("Dismiss")}
          </button>
          <button
            onClick={onPickAnother}
            className="flex h-8 items-center rounded-full bg-raised px-4 text-[13px] font-medium text-ink transition-opacity hover:opacity-85"
          >
            {live ? t("Other sources") : t("Pick another")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto absolute left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/12 bg-black/85 py-2.5 ps-3.5 pe-2.5 shadow-[0_18px_48px_-18px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl animate-in fade-in slide-in-from-top-2 duration-300 ${place}`}
      role="status"
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        style={{ background: variant === "check" ? "rgba(255,255,255,0.08)" : `${copy.accent}26` }}
      >
        <Icon size={14} strokeWidth={2.4} style={{ color: copy.accent }} />
      </span>
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="text-[13px] font-semibold text-white">{copy.title}</span>
        <span className="text-[11px] text-white/55">{copy.sub}</span>
      </div>
      <div className="flex items-center gap-1.5 ps-1">
        <button
          onClick={onDismiss}
          className="flex h-7 items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold text-white/75 transition-colors hover:bg-white/8 hover:text-white"
          aria-label={t("Dismiss")}
        >
          {variant === "check" ? t("Looks good") : t("Dismiss")}
        </button>
        <button
          onClick={onPickAnother}
          className="flex h-7 items-center gap-1.5 rounded-full bg-white/12 px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-white/22"
        >
          {live ? t("Other sources") : t("Pick another")}
        </button>
      </div>
    </div>
  );
}
