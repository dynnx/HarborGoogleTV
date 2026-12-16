import { useId, useMemo, useState } from "react";
import { ChevronDown, EyeOff } from "lucide-react";
import { useT } from "@/lib/i18n";
import { hiddenGroups } from "@/lib/streams/hidden-reasons";
import type { Rejection } from "@/lib/streams/trust";

const NAMES_SHOWN = 6;

/** What the checks and the limits took out of the list, with the reason for each. */
export function HiddenSources({
  rejected,
  onShowAll,
}: {
  rejected: Rejection[];
  onShowAll?: () => void;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => (open ? hiddenGroups(t, rejected) : []), [open, t, rejected]);
  if (rejected.length === 0) return null;
  return (
    <section className="rounded-2xl border border-edge-soft/70 bg-canvas/60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-5 py-3 text-start text-[13.5px] font-medium text-ink-muted transition-colors hover:text-ink"
      >
        <EyeOff size={16} strokeWidth={2} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1">
          {rejected.length === 1
            ? t("1 source hidden as fake, mismatched or outside your limits")
            : t("{n} sources hidden as fake, mismatched or outside your limits", {
                n: rejected.length,
              })}
        </span>
        <ChevronDown
          size={16}
          strokeWidth={2.2}
          aria-hidden
          className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-4 border-t border-edge-soft/60 px-5 py-4">
          {groups.map((group) => (
            <div key={group.label} className="flex min-w-0 flex-col gap-1">
              <p className="text-[13px] font-semibold text-ink">
                {group.label}
                <span className="ms-2 font-normal tabular-nums text-ink-subtle">
                  {group.names.length}
                </span>
              </p>
              <ul className="flex min-w-0 flex-col gap-0.5">
                {group.names.slice(0, NAMES_SHOWN).map((name, i) => (
                  <li key={`${i}|${name}`} title={name} className="truncate text-[12.5px] text-ink-muted">
                    {name}
                  </li>
                ))}
                {group.names.length > NAMES_SHOWN && (
                  <li className="text-[12.5px] text-ink-subtle">
                    {t("and {n} more", { n: group.names.length - NAMES_SHOWN })}
                  </li>
                )}
              </ul>
            </div>
          ))}
          {onShowAll && (
            <button
              type="button"
              onClick={onShowAll}
              className="self-start rounded-full bg-elevated px-4 py-2 text-[12.5px] font-semibold text-ink ring-1 ring-edge-soft transition-transform hover:scale-[1.02] active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:scale-100"
            >
              {t("Show everything anyway")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
