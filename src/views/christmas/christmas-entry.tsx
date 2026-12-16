import { ArrowRight, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { ChristmasHills, ChristmasTree } from "./christmas-art";
import "./christmas-entry.css";

export function ChristmasInvitation({
  onOpen,
  onDismiss,
  collapsed = false,
  greeting,
}: {
  onOpen: () => void;
  onDismiss: () => void;
  collapsed?: boolean;
  /** "10 days until Christmas", while the countdown is on. */
  greeting?: string;
}) {
  const t = useT();
  // Dismissal keeps a small entry point; the seasonal setting can hide it entirely.
  if (collapsed)
    return (
      <button
        type="button"
        data-christmas-invitation="collapsed"
        className="christmas-invitation-chip"
        onClick={onOpen}
        title={t("christmas.enter")}
      >
        <ChristmasTree className="christmas-invitation-chip-art" />
        <span>{greeting ?? t("christmas.title")}</span>
      </button>
    );
  return (
    <div className="christmas-invitation-shell">
      <button
        type="button"
        data-christmas-invitation
        className="christmas-invitation"
        onClick={onOpen}
      >
        <span className="christmas-invitation-landscape" aria-hidden="true">
          <ChristmasHills />
          <span className="christmas-invitation-pine pine-far" />
          <span className="christmas-invitation-pine pine-near" />
        </span>
        <span className="christmas-invitation-tree" aria-hidden="true">
          <ChristmasTree className="christmas-invitation-tree-art" />
        </span>
        <span className="christmas-invitation-copy">
          <strong>{t("christmas.title")}</strong>
          <span>{greeting ?? t("christmas.cta.description")}</span>
        </span>
        <span className="christmas-invitation-action">
          {t("christmas.enter")}
          <ArrowRight size={17} aria-hidden className="dir-icon" />
        </span>
      </button>
      <span className="christmas-invitation-dismiss-zone">
        <button
          type="button"
          className="christmas-invitation-dismiss group/x"
          onClick={onDismiss}
          aria-label={t("christmas.shrink")}
          title={t("christmas.shrink")}
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-canvas/85 text-ink-muted ring-1 ring-white/12 backdrop-blur-sm transition-colors group-hover/x:bg-canvas group-hover/x:text-ink">
            <X size={14} strokeWidth={2} aria-hidden />
          </span>
        </button>
      </span>
    </div>
  );
}

/** The countdown by itself, where there is no Christmas page to open. */
export function ChristmasGreeting({ greeting }: { greeting: string }) {
  return (
    <span className="christmas-invitation-chip" data-christmas-greeting>
      <ChristmasTree className="christmas-invitation-chip-art" />
      <span>{greeting}</span>
    </span>
  );
}
