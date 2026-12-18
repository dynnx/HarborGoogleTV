import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { CalendarClock, Check, List, Plus, Server, Trash2 } from "lucide-react";
import type { IptvPlaylistSource } from "@/lib/iptv/types";
import { readPlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "./bp-back";
import { BpConfirm } from "./bp-confirm";
import { useBpT } from "./bp-i18n";
import { bpSourceInitials } from "./bp-live-source-button";
import { BpLiveSetup } from "./bp-live-setup";
import { BpsIconButton, BpsSurface, bpsFocus, useBpStudio } from "./studio";
import { BP_ROW_FLUSH } from "./onboarding/bp-step-parts";
import { bpFirstVisible } from "./bp-visible";
import { currentBpFocus, setBpFocus } from "./use-bp-focus";

const LIFT = { "--bp-focus-lift-wide": "1.012" } as CSSProperties;

type Pane = "list" | "add";

function kindLabel(kind: string | undefined, t: (k: string) => string): string {
  if (kind === "xtream") return t("Xtream");
  return "M3U";
}

const KIND_ICON = { xtream: Server, epg: CalendarClock };

/** One line of the dialog in Studio: an icon, a name with a grey line under it, a tick when chosen. */
function BpSourceRow({
  buttonRef,
  icon,
  title,
  note,
  picked,
  onSelect,
}: {
  buttonRef?: Ref<HTMLButtonElement>;
  icon: ReactNode;
  title: string;
  note: string;
  picked?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      {...bpsFocus({ onSelect })}
      ref={buttonRef}
      data-bps="row"
      aria-pressed={picked}
      className="group flex min-h-[clamp(64px,9.4vh,100px)] min-w-0 flex-1 shrink-0 items-center gap-[clamp(12px,1.1vw,20px)] rounded-[var(--bp-r-sm)] px-[clamp(12px,1.1vw,20px)] text-start text-ink"
    >
      <span className="grid h-[clamp(42px,6vh,64px)] w-[clamp(42px,6vh,64px)] shrink-0 place-items-center rounded-[var(--bp-r-xs)] bg-raised text-ink-muted group-data-[bp-focus=true]:bg-canvas/10">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <span className="truncate text-[clamp(15.5px,2.2vh,24px)] font-medium">{title}</span>
        <span className="truncate text-[clamp(13px,1.85vh,20px)] text-ink-muted">{note}</span>
      </span>
      {picked && <Check aria-hidden size={22} strokeWidth={2.5} className="shrink-0" />}
    </button>
  );
}

export function BpLiveSources({
  sources,
  activeId,
  channelCount,
  startInAdd,
  onPick,
  onAdded,
  onClose,
}: {
  sources: IptvPlaylistSource[];
  activeId: string;
  channelCount: number;
  startInAdd?: boolean;
  onPick: (id: string) => void;
  onAdded: (id: string) => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [pane, setPane] = useState<Pane>(startInAdd ? "add" : "list");
  const [removing, setRemoving] = useState<IptvPlaylistSource | null>(null);
  const keep = useCallback(() => setRemoving(null), []);
  const seedRef = useRef<HTMLButtonElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const activeAt = Math.max(
    0,
    sources.findIndex((s) => s.id === activeId),
  );

  useEffect(() => {
    const prev = currentBpFocus(bpFirstVisible("[data-bp-root]"));
    return () => {
      if (prev?.isConnected) {
        setBpFocus(prev, { silent: true });
        return;
      }
      const back = document.querySelector<HTMLElement>(
        '[data-bp-restore-key="bp-live-source-trigger"]',
      );
      if (back) setBpFocus(back, { silent: true });
    };
  }, []);

  // Focus is seeded on every pane swap: list seeds its active row, add seeds
  // BpLiveSetup's Back button. Without this the ring is lost across a swap,
  // because the shell's autofocus pass only seeds on an arrow press.
  useEffect(() => {
    if (pane === "list") {
      if (seedRef.current) setBpFocus(seedRef.current, { silent: true });
      return;
    }
    const back = bodyRef.current?.querySelector<HTMLElement>(
      '[data-bp-restore-key="bp-live-setup-back"]',
    );
    if (back) setBpFocus(back, { silent: true });
  }, [pane]);

  // Registered once. Doing it again on every render put this above an open
  // "Remove?" question, and Back then closed the whole dialog instead of the question.
  const backRef = useRef<() => void>(() => {});
  useEffect(() => {
    backRef.current = () => (pane === "add" ? setPane("list") : onClose());
  });
  useEffect(
    () =>
      pushBpBack(() => {
        SFX.close();
        backRef.current();
        return true;
      }),
    [],
  );

  const question = removing && (
    <BpConfirm
      title={t("Remove {name}?", { name: removing.name })}
      body={t("Its channels leave Live TV on this device. You can add it again later.")}
      cancelLabel={t("Keep it")}
      confirmLabel={t("Remove")}
      onCancel={keep}
      onConfirm={() => {
        const gone = removing;
        setRemoving(null);
        if (!writePlaylists(readPlaylists().filter((p) => p.id !== gone.id))) return;
        const next = sources.find((s) => s.id !== gone.id);
        if (!next) onClose();
        else if (gone.id === activeId) onPick(next.id);
      }}
    />
  );
  const root = question ? document.querySelector<HTMLElement>("[data-bp-root]") : null;
  // In Studio it sits over the sources window, so it is centred on it and not on the whole screen.
  const confirm = studio ? question : root && createPortal(question, root);

  const setup = (
    <BpLiveSetup
      backLabel={t("Sources")}
      onBack={() => setPane("list")}
      onSaved={onAdded}
      onDone={onClose}
    />
  );

  if (studio) {
    return (
      <div
        role="dialog"
        aria-label={t("Live TV sources")}
        data-bp-dialog
        className="absolute inset-0 z-[70] flex items-center justify-center bg-black/70 [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
      >
        <BpsSurface width={pane === "list" ? "680px" : "920px"} className="flex flex-col">
          {pane === "list" && (
            <h2 className="shrink-0 px-[clamp(24px,2.2vw,40px)] pt-[clamp(20px,3.2vh,36px)] text-[clamp(21px,3.1vh,34px)] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
              {t("Live TV sources")}
            </h2>
          )}
          <div
            ref={bodyRef}
            data-bp-scroll-y
            data-bp-center
            className={`flex min-h-0 flex-col gap-[2px] overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              pane === "list"
                ? "mt-[clamp(6px,1vh,14px)] px-[clamp(12px,1.2vw,24px)] pb-[clamp(16px,2.4vh,28px)] pt-[8px]"
                : "px-[clamp(24px,2.2vw,40px)] py-[clamp(20px,3.2vh,36px)]"
            }`}
          >
            {pane === "list" ? (
              <>
                {sources.map((s, i) => {
                  const on = s.id === activeId;
                  const Icon = KIND_ICON[s.kind as keyof typeof KIND_ICON] ?? List;
                  return (
                    <div
                      key={s.id}
                      data-bp-row
                      style={BP_ROW_FLUSH}
                      className="flex shrink-0 items-center gap-[clamp(10px,0.9vw,16px)] pe-[8px]"
                    >
                      <BpSourceRow
                        buttonRef={i === activeAt ? seedRef : undefined}
                        icon={<Icon size={22} strokeWidth={1.9} />}
                        title={s.name}
                        note={`${kindLabel(s.kind, t)}${
                          on ? ` · ${t("{n} channels", { n: channelCount.toLocaleString() })}` : ""
                        }`}
                        picked={on}
                        onSelect={() => {
                          onPick(s.id);
                          onClose();
                        }}
                      />
                      <BpsIconButton
                        icon={<Trash2 size={20} strokeWidth={2} />}
                        label={t("Remove {name}", { name: s.name })}
                        onSelect={() => setRemoving(s)}
                        // As tall as the row: a shorter button counts the row beside it as "below".
                        className="!h-[clamp(64px,9.4vh,100px)] !rounded-[var(--bp-r-sm)]"
                      />
                    </div>
                  );
                })}
                <BpSourceRow
                  icon={<Plus size={24} strokeWidth={2.2} />}
                  title={t("Add a source")}
                  note={t("M3U link, Xtream login, or guide data")}
                  onSelect={() => setPane("add")}
                />
              </>
            ) : (
              setup
            )}
          </div>
        </BpsSurface>
        {confirm}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label={t("Live TV sources")}
      data-bp-dialog
      className="absolute inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_oklab,var(--bp-void)_78%,transparent)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_both] motion-reduce:[animation:none]"
    >
      <div className="flex max-h-[82vh] w-[min(80vw,720px)] flex-col gap-[clamp(14px,2vh,28px)] rounded-[var(--bp-r-lg)] bg-[var(--bp-panel)] p-[clamp(22px,2.6vw,42px)]">
        {pane === "list" && (
          <h2 className="font-display text-[clamp(20px,2.9vh,34px)] font-semibold tracking-[-0.02em] text-ink">
            {t("Live TV sources")}
          </h2>
        )}

        <div
          ref={bodyRef}
          data-bp-scroll-y
          data-bp-center
          className="-mx-[16px] flex min-h-0 flex-col gap-[clamp(7px,0.8vh,13px)] overflow-y-auto px-[16px] py-[clamp(10px,1.2vh,18px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {pane === "list" ? (
            <>
              {sources.map((s, i) => {
                const on = s.id === activeId;
                return (
                  <div
                    key={s.id}
                    data-bp-row
                    style={BP_ROW_FLUSH}
                    className="flex shrink-0 items-center gap-[clamp(8px,0.8vw,14px)]"
                  >
                    <button
                      ref={i === activeAt ? seedRef : undefined}
                      type="button"
                      data-bp-focusable
                      data-bp-tile="wide"
                      style={LIFT}
                      aria-pressed={on}
                      onClick={() => {
                        SFX.click();
                        onPick(s.id);
                        onClose();
                      }}
                      className="flex h-[clamp(64px,7vh,88px)] min-w-0 flex-1 items-center gap-[clamp(12px,1.1vw,20px)] rounded-[var(--bp-r-sm)] bg-[var(--bp-panel-2)] px-[clamp(14px,1.3vw,24px)] text-start data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
                    >
                      <span className="grid h-[clamp(40px,4.6vh,58px)] w-[clamp(40px,4.6vh,58px)] shrink-0 place-items-center rounded-[var(--bp-r-xs)] bg-[color-mix(in_oklab,var(--color-ink)_10%,transparent)] text-[clamp(13px,1.7vh,20px)] font-bold text-ink">
                        {bpSourceInitials(s.name)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[clamp(15px,2vh,24px)] font-semibold text-ink">
                          {s.name}
                        </span>
                        <span className="truncate text-[clamp(11.5px,1.5vh,16px)] font-medium text-ink-subtle">
                          {kindLabel(s.kind, t)}
                          {on
                            ? ` · ${t("{n} channels", { n: channelCount.toLocaleString() })}`
                            : ""}
                        </span>
                      </span>
                      {on && (
                        <Check
                          size={22}
                          strokeWidth={2.6}
                          className="shrink-0 text-[var(--bp-live)]"
                        />
                      )}
                    </button>
                    <button
                      type="button"
                      data-bp-focusable
                      data-bp-chip
                      aria-label={t("Remove {name}", { name: s.name })}
                      onClick={() => {
                        SFX.click();
                        setRemoving(s);
                      }}
                      className="grid h-[clamp(64px,7vh,88px)] w-[clamp(56px,6vh,76px)] shrink-0 place-items-center rounded-[var(--bp-r-sm)] border border-[var(--bp-edge-2)] text-ink-subtle"
                    >
                      <Trash2 size={20} strokeWidth={2.2} />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                data-bp-focusable
                data-bp-tile="wide"
                style={LIFT}
                onClick={() => {
                  SFX.open();
                  setPane("add");
                }}
                className="mt-[clamp(4px,0.6vh,10px)] flex h-[clamp(60px,6.6vh,82px)] shrink-0 items-center gap-[clamp(12px,1.1vw,20px)] rounded-[var(--bp-r-sm)] border border-dashed border-[var(--bp-edge-2)] px-[clamp(14px,1.3vw,24px)] text-start data-[bp-focus=true]:border-transparent data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
              >
                <span className="grid h-[clamp(40px,4.6vh,58px)] w-[clamp(40px,4.6vh,58px)] shrink-0 place-items-center rounded-[var(--bp-r-xs)] bg-[color-mix(in_oklab,var(--color-ink)_10%,transparent)] text-ink">
                  <Plus size={24} strokeWidth={2.4} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[clamp(15px,2vh,24px)] font-semibold text-ink">
                    {t("Add a source")}
                  </span>
                  <span className="truncate text-[clamp(11.5px,1.5vh,16px)] font-medium text-ink-subtle">
                    {t("M3U link, Xtream login, or guide data")}
                  </span>
                </span>
              </button>
            </>
          ) : (
            setup
          )}
        </div>
      </div>
      {confirm}
    </div>
  );
}
