import { Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { EMPTY_PLAYLIST_FORM, type PlaylistFormValue } from "@/lib/iptv/playlist-entry";
import type { LiveSuggestion } from "@/lib/iptv/suggestions";
import { useLiveSuggestions } from "@/lib/iptv/use-live-suggestions";

/**
 * Free channel lists. Picking one says where its channels come from and asks;
 * only then is it added. `compact` fits the playlist menu.
 */
export function LiveSuggestions({
  onAdd,
  compact = false,
}: {
  onAdd: (entry: PlaylistFormValue) => void;
  compact?: boolean;
}) {
  const t = useT();
  const suggestions = useLiveSuggestions();
  const [asking, setAsking] = useState<string | null>(null);
  if (suggestions.length === 0) return null;

  const add = (suggestion: LiveSuggestion) => {
    setAsking(null);
    onAdd({
      ...EMPTY_PLAYLIST_FORM,
      name: t(suggestion.name, suggestion.nameVars),
      kind: "m3u",
      url: suggestion.url,
    });
  };

  const rows = suggestions.map((suggestion) => (
    <SuggestionRow
      key={suggestion.id}
      suggestion={suggestion}
      compact={compact}
      open={asking === suggestion.id}
      onToggle={() => setAsking((now) => (now === suggestion.id ? null : suggestion.id))}
      onAdd={() => add(suggestion)}
    />
  ));

  if (compact)
    return (
      <section className="border-t border-edge-soft/55 pb-1.5 pt-3">
        <h3 className="px-3.5 pb-1 text-[12px] font-semibold text-ink-subtle">
          {t("Free channel lists")}
        </h3>
        {rows}
      </section>
    );
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-[18px] font-semibold tracking-tight text-ink">
          {t("Free channel lists")}
        </h2>
        <p className="text-[13.5px] leading-relaxed text-ink-muted">
          {t("No provider? These are free to watch. Nothing is added until you say so.")}
        </p>
      </div>
      <div className="divide-y divide-edge-soft overflow-hidden rounded-2xl border border-edge-soft bg-elevated/40">
        {rows}
      </div>
    </section>
  );
}

function SuggestionRow({
  suggestion,
  compact,
  open,
  onToggle,
  onAdd,
}: {
  suggestion: LiveSuggestion;
  compact: boolean;
  open: boolean;
  onToggle: () => void;
  onAdd: () => void;
}) {
  const t = useT();
  const name = t(suggestion.name, suggestion.nameVars);
  const detailId = `live-suggestion-${suggestion.id}`;
  const small = compact ? "text-[12px]" : "text-[13px]";
  const pad = compact ? "px-3.5" : "px-5";
  const button = compact ? "h-9 rounded-lg px-3 text-[12.5px]" : "h-10 rounded-xl px-4 text-[14px]";
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        className={`flex w-full items-center gap-4 text-start transition-colors hover:bg-raised ${pad} ${
          compact ? "py-2.5" : "py-4"
        }`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={`truncate font-semibold text-ink ${compact ? "text-[13.5px]" : "text-[16px]"}`}
          >
            {name}
          </span>
          <span className={`leading-snug text-ink-muted ${small}`}>{t(suggestion.pitch)}</span>
        </span>
        <Plus
          size={compact ? 15 : 18}
          strokeWidth={2.2}
          aria-hidden
          className={`shrink-0 text-ink-subtle transition-transform motion-reduce:transition-none ${
            open ? "rotate-45" : ""
          }`}
        />
      </button>
      {open && (
        <div id={detailId} className={`flex flex-col gap-3 pb-4 ${pad}`}>
          <p className={`leading-relaxed text-ink-muted ${small}`}>
            {t(suggestion.source, suggestion.sourceVars)}{" "}
            {t("You can switch sources or remove it at any time.")}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              autoFocus
              onClick={onAdd}
              className={`bg-ink font-semibold text-canvas transition-opacity hover:opacity-90 ${button}`}
            >
              {t("Add {name}", { name })}
            </button>
            <button
              type="button"
              onClick={onToggle}
              className={`font-medium text-ink-muted transition-colors hover:text-ink ${button}`}
            >
              {t("Not now")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
