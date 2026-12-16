import { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import {
  offeredSuggestions,
  suggestionPlaylist,
  type LiveSuggestion,
} from "@/lib/iptv/suggestions";
import { usePlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { BpConfirm } from "./bp-confirm";
import { useBpT } from "./bp-i18n";

export function useBpLiveSuggestions(): LiveSuggestion[] {
  const { settings } = useSettings();
  const { activeProfile } = useProfiles();
  const playlists = usePlaylists();
  const kid = !!activeProfile?.kid;
  return useMemo(
    () => offeredSuggestions(settings.region, playlists, kid),
    [settings.region, playlists, kid],
  );
}

/**
 * The free channel lists, one rail row each from `firstRow`. Picking one says
 * where it comes from and asks before anything is added.
 */
export function BpLiveSuggestions({
  suggestions,
  firstRow,
  onAdded,
}: {
  suggestions: LiveSuggestion[];
  firstRow: number;
  onAdded?: (id: string) => void;
}) {
  const t = useBpT();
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
        <div key={s.id} data-bp-rail-row={String(firstRow + i)} className="shrink-0">
          <button
            type="button"
            data-bp-focusable
            data-bp-tile="wide"
            data-bp-restore-key={`live-suggestion:${s.id}`}
            onClick={() => {
              SFX.click();
              setAsking(s);
            }}
            className="group flex w-full items-center gap-[clamp(12px,1.1vw,20px)] rounded-[var(--bp-r-sm)] bg-[var(--bp-panel-2)] px-[clamp(14px,1.3vw,24px)] py-[clamp(10px,1.3vh,18px)] text-start data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
              <span className="truncate text-[clamp(17px,2.2vh,24px)] font-semibold text-ink">
                {t(s.name, s.nameVars)}
              </span>
              <span className="text-[clamp(14px,1.8vh,18px)] font-medium leading-snug text-ink-subtle group-data-[bp-focus=true]:text-ink">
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
