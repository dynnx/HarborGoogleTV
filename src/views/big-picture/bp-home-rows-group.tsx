import { useLayoutEffect, useMemo, useRef } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { isRowHidden, toggleRowHidden } from "@/lib/home-customization";
import { useSettings } from "@/lib/settings";
import { setBpFocus } from "./bp-focus-core";
import {
  bpOwnRowSlots,
  moveBpOwnRow,
  safeHomeRows,
  type BpOwnRowKey,
  type BpOwnRowSlot,
} from "./bp-home-rows";
import { useBpT } from "./bp-i18n";
import { BpsIconButton, BpsSettingsGroup, BpsSettingsRow } from "./studio";
import { useBpCatalog } from "./use-bp-catalog";
import { useBpMangaAllowed } from "./use-bp-own-rows";

const restoreKey = (key: BpOwnRowKey, part: "show" | "up" | "down") =>
  `settings:home-row:${key}:${part}`;

/**
 * Settings, Home: Harbor's own rows, on or off and where they stand. It writes the same saved
 * layout as "Customize home" on the Mac, so a change here is a change on every device.
 */
export function BpHomeRowsGroup() {
  const t = useBpT();
  const { settings, update } = useSettings();
  const { rows } = useBpCatalog();
  const manga = useBpMangaAllowed();
  const custom = useMemo(() => safeHomeRows(settings.homeRows), [settings.homeRows]);
  const catalog = useMemo(() => rows.map((row) => row.key), [rows]);
  const slots = bpOwnRowSlots(custom, catalog).filter((slot) => manga || slot.key !== "home-manga");
  const order = slots.map((slot) => slot.key).join(",");
  const held = useRef<string | null>(null);

  // Swapping two rows can take the pressed button out of the page for a moment, which drops
  // the ring. It goes back to that same button, now one place up or down.
  useLayoutEffect(() => {
    const key = held.current;
    held.current = null;
    if (!key) return;
    const el = document.querySelector<HTMLElement>(`[data-bp-restore-key="${CSS.escape(key)}"]`);
    if (el && el !== document.activeElement) setBpFocus(el, { silent: true });
  }, [order]);

  const nameOf: Record<BpOwnRowKey, string> = {
    "home-manga": custom.renamed["home-manga"] ?? t("Continue Reading"),
    "new-episodes": custom.renamed["new-episodes"] ?? t("New Releases"),
    "coming-up": custom.renamed["coming-up"] ?? t("Coming Up"),
  };
  const placeOf = ({ after }: BpOwnRowSlot) => {
    if (after === null) return t("Under Continue Watching");
    return t("Under {name}", { name: rows.find((row) => row.key === after)?.name ?? after });
  };

  const move = (key: BpOwnRowKey, delta: -1 | 1) => {
    const next = moveBpOwnRow(custom, catalog, key, delta);
    if (next === custom) return;
    held.current = restoreKey(key, delta < 0 ? "up" : "down");
    update({ homeRows: next });
  };

  return (
    <BpsSettingsGroup
      title={t("Home rows")}
      description={t("Choose which of these rows Home shows, and move them up or down.")}
    >
      {slots.map((slot) => {
        const on = !isRowHidden(custom, slot.key);
        const canUp = moveBpOwnRow(custom, catalog, slot.key, -1) !== custom;
        const canDown = moveBpOwnRow(custom, catalog, slot.key, 1) !== custom;
        return (
          <div
            key={slot.key}
            data-bp-line
            className="flex items-center gap-[clamp(8px,0.7vw,14px)] pe-[8px]"
          >
            <div className="min-w-0 flex-1">
              <BpsSettingsRow
                title={nameOf[slot.key]}
                description={on ? placeOf(slot) : t("Hidden")}
                on={on}
                restoreKey={restoreKey(slot.key, "show")}
                onSelect={() => update({ homeRows: toggleRowHidden(custom, slot.key) })}
              />
            </div>
            <BpsIconButton
              icon={<ArrowUp aria-hidden size={20} strokeWidth={2} />}
              label={`${t("Move up")}, ${nameOf[slot.key]}`}
              className={canUp ? "" : "opacity-45"}
              restoreKey={restoreKey(slot.key, "up")}
              onSelect={() => move(slot.key, -1)}
            />
            <BpsIconButton
              icon={<ArrowDown aria-hidden size={20} strokeWidth={2} />}
              label={`${t("Move down")}, ${nameOf[slot.key]}`}
              className={canDown ? "" : "opacity-45"}
              restoreKey={restoreKey(slot.key, "down")}
              onSelect={() => move(slot.key, 1)}
            />
          </div>
        );
      })}
    </BpsSettingsGroup>
  );
}
