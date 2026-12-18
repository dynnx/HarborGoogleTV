import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { suggestionPlaylist, type LiveSuggestion } from "@/lib/iptv/suggestions";
import { usePlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { BpConfirm } from "./bp-confirm";
import { useBpT } from "./bp-i18n";
import { useBpStudio } from "./studio";

export { useLiveSuggestions as useBpLiveSuggestions } from "@/lib/iptv/use-live-suggestions";

// One button fills the row, so Left leaves for the menu and not for a card further down.
const ROW = { paddingInline: 0, marginInline: 0, contentVisibility: "visible" } as const;

/**
 * The free channel lists, one rail row each from `firstRow`. Picking one says
 * where it comes from and asks before anything is added.
 */
export function BpLiveSuggestions({
  suggestions,
  firstRow,
  seed,
  onAdded,
}: {
  suggestions: LiveSuggestion[];
  firstRow: number;
  /** Nothing stands above the list, so the ring starts on its first row. */ seed?: boolean;
  onAdded?: (id: string) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const { settings, update } = useSettings();
  const playlists = usePlaylists();
  const [asking, setAsking] = useState<LiveSuggestion | null>(null);
  const cancel = useCallback(() => setAsking(null), []);

  const add = (suggestion: LiveSuggestion) => {
    setAsking(null);
    const entry = suggestionPlaylist(suggestion, t(suggestion.name, suggestion.nameVars));
    if (!writePlaylists([...playlists, entry])) return;
    if (!settings.showPlaylistsTab) update({ showPlaylistsTab: true });
    onAdded?.(entry.id);
  };

  // The dialog covers the page, and every caller scrolls.
  const root = asking ? document.querySelector<HTMLElement>("[data-bp-root]") : null;

  return (
    <>
      {suggestions.map((s, i) => (
        <div
          key={s.id}
          data-bp-row
          data-bp-rail-row={String(firstRow + i)}
          style={ROW}
          className="shrink-0"
        >
          <button
            type="button"
            data-bp-focusable
            data-bp-tile={studio ? undefined : "wide"}
            data-bps={studio ? "row" : undefined}
            data-bp-autofocus={seed && i === 0 ? "true" : undefined}
            data-bp-restore-key={`live-suggestion:${s.id}`}
            onClick={() => {
              SFX.click();
              setAsking(s);
            }}
            className={`group flex w-full items-center gap-[clamp(12px,1.1vw,20px)] rounded-[var(--bp-r-sm)] px-[clamp(14px,1.3vw,24px)] py-[clamp(10px,1.3vh,18px)] text-start ${
              studio
                ? "bg-[var(--bp-glass)]"
                : "bg-[var(--bp-panel-2)] data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
            }`}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
              <span
                className={`truncate text-[clamp(17px,2.2vh,24px)] text-ink ${studio ? "font-medium" : "font-semibold"}`}
              >
                {t(s.name, s.nameVars)}
              </span>
              <span
                className={`text-[clamp(14px,1.8vh,18px)] leading-snug ${
                  studio
                    ? "text-ink-muted"
                    : "font-medium text-ink-subtle group-data-[bp-focus=true]:text-ink"
                }`}
              >
                {t(s.pitch)}
              </span>
            </span>
            <Plus size={22} strokeWidth={2.4} className="shrink-0 text-ink-subtle" />
          </button>
        </div>
      ))}
      {asking &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Add {name}?", { name: t(asking.name, asking.nameVars) })}
            body={`${t(asking.source, asking.sourceVars)} ${t("You can switch sources or remove it at any time.")}`}
            cancelLabel={t("Not now")}
            confirmLabel={t("Add")}
            onCancel={cancel}
            onConfirm={() => add(asking)}
            width="680px"
          />,
          root,
        )}
    </>
  );
}
