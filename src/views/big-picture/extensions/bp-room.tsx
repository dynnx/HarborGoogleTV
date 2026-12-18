import { useEffect, useRef, useState, type ReactNode } from "react";
import { Smartphone } from "lucide-react";
import { SFX } from "@/lib/sfx";
import { useView } from "@/lib/view";
import { BpPanel } from "../addons/bp-addon-dialogs";
import { pushBpBack } from "../bp-back";
import { BODY, TITLE } from "../bp-connect-parts";
import { useBpT } from "../bp-i18n";
import { bpInChrome } from "../bp-focus-core";
import { BpChip } from "../bp-library-chips";
import { bpStyleVisible } from "../bp-visible";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { BpActionRow } from "../bp-action-row";
import {
  BpsButton,
  BpsDialog,
  BpsMenuItem,
  BpsPageHeader,
  BpsSettingsRow,
  BpsSkeleton,
  useBpStudio,
} from "../studio";
import { useBpNoTitle } from "../bp-focus-meta";
import { currentBpFocus, setBpFocus } from "../use-bp-focus";

export const GROUP = "mt-[clamp(10px,1.8vh,24px)]";
export const HEADING = `${GROUP} text-[clamp(11px,1.5vh,17px)] font-bold uppercase tracking-[0.18em] text-ink-subtle [[data-bp-studio]_&]:mt-[clamp(16px,2.8vh,36px)] [[data-bp-studio]_&]:text-[clamp(17px,2.5vh,28px)] [[data-bp-studio]_&]:font-semibold [[data-bp-studio]_&]:normal-case [[data-bp-studio]_&]:tracking-[-0.01em] [[data-bp-studio]_&]:text-ink`;
export const NOTE =
  "max-w-[80ch] text-[clamp(13px,1.8vh,21px)] leading-[1.45] text-ink-subtle [[data-bp-studio]_&]:text-[clamp(14.5px,2vh,22px)] [[data-bp-studio]_&]:text-ink-muted";

export function focusBpKey(key: string, scope: ParentNode = document): boolean {
  for (const el of scope.querySelectorAll<HTMLElement>("[data-bp-restore-key]")) {
    if (el.dataset.bpRestoreKey !== key || el.closest("[inert]") || !bpStyleVisible(el)) continue;
    // Closing the page above already sent the ring to the first stop, and the list is on its way up.
    const list = el.closest("[data-bp-scroll-y]");
    list?.scrollTo({ top: list.scrollTop });
    return setBpFocus(el, { silent: true });
  }
  return false;
}

/** From a page's first row nothing above can be reached, so the title comes back with it. */
export function bpShowTop(event: { target: EventTarget }): void {
  const el = event.target as HTMLElement;
  const list = el.closest<HTMLElement>("[data-bp-scroll-y]");
  const row = el.closest("[data-bp-rail-row]");
  if (!list || !row || row !== list.querySelector("[data-bp-rail-row]")) return;
  requestAnimationFrame(() => {
    const at = el.getBoundingClientRect().bottom + list.scrollTop;
    if (
      !list.scrollTop ||
      el.dataset.bpFocus !== "true" ||
      at > list.getBoundingClientRect().bottom - 80
    )
      return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
  });
}

const firstStop = (page: HTMLElement | null) =>
  page?.querySelector<HTMLElement>("[data-bp-autofocus='true']") ??
  page?.querySelector<HTMLElement>("[data-bp-focusable]:not([data-bp-disabled])");

/** The title of a page, what it is for, and one line on how the last thing went. */
export function BpRoomHead({
  title,
  note,
  status,
}: {
  title: string;
  note?: string;
  status?: string | null;
}) {
  const studio = useBpStudio();
  return studio ? (
    <div className="mb-[clamp(6px,1.2vh,16px)] flex flex-col gap-[6px]">
      <BpsPageHeader title={<span dir="auto">{title}</span>} />
      {note && <p className={`${NOTE} break-words`}>{note}</p>}
      {status !== undefined && (
        <p
          role="status"
          className={
            status
              ? "mt-[4px] text-[clamp(14.5px,2vh,22px)] font-medium leading-[1.45] text-ink"
              : "sr-only"
          }
        >
          {status}
        </p>
      )}
    </div>
  ) : (
    <div className="flex flex-col gap-[6px]">
      <h1 dir="auto" className={TITLE}>
        {title}
      </h1>
      {note && <p className={`${BODY} max-w-[72ch] text-ink-subtle`}>{note}</p>}
      {status !== undefined && (
        <p
          role="status"
          className="min-h-[1.5em] text-[clamp(13px,1.8vh,21px)] font-semibold text-ink"
        >
          {status}
        </p>
      )}
    </div>
  );
}

/**
 * One page of a room. With `onBack` it is a page inside the room: it takes the
 * ring when it opens, Back closes it, and the ring goes home to `returnKey`.
 * A hidden page keeps its place but can't be reached.
 */
export function BpRoom({
  title,
  note,
  status,
  hidden,
  returnKey,
  onBack,
  children,
}: {
  title: string;
  note?: string;
  status?: string | null;
  hidden?: boolean;
  returnKey?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  useBpNoTitle();
  const page = useRef<HTMLDivElement | null>(null);
  const back = useRef(onBack);
  back.current = onBack;
  const inside = !!onBack;
  const { picker, player } = useView();
  const playing = Boolean(picker || player);
  const left = useRef<HTMLElement | null>(null);
  const played = useRef(false);

  // The player takes the ring with it when it closes, so it goes back to what started it.
  useEffect(() => {
    if (playing) played.current = true;
    if (playing || hidden || !played.current) return;
    played.current = false;
    const frame = requestAnimationFrame(() => {
      if (left.current && page.current?.contains(left.current))
        setBpFocus(left.current, { silent: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, hidden]);

  // When the row under the ring is removed the ring stays in the room, not up in the menu.
  useEffect(() => {
    if (hidden || playing || !left.current || left.current.isConnected) return;
    left.current = null;
    window.setTimeout(() => {
      const held = currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"));
      const first = firstStop(page.current);
      if (first && (!held || bpInChrome(held))) setBpFocus(first, { silent: true });
    }, 60);
  });

  useEffect(() => {
    const first = firstStop(page.current);
    // A room that had to load first opens after the shell gave the ring to the menu.
    const held = currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"));
    if (first && (inside || !page.current?.contains(held))) setBpFocus(first, { silent: true });
    if (!inside) return;
    const off = pushBpBack(() => {
      SFX.close();
      back.current?.();
      return true;
    });
    return () => {
      off();
      if (returnKey) requestAnimationFrame(() => focusBpKey(returnKey));
    };
  }, [inside, returnKey]);

  return (
    <div
      ref={page}
      inert={hidden || undefined}
      onFocusCapture={(event) => {
        left.current = event.target as HTMLElement;
        bpShowTop(event);
      }}
      className={`flex flex-col pt-[var(--bp-page-top)] ${
        hidden ? "invisible absolute inset-0" : "relative h-full"
      }`}
    >
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <BpRoomHead title={title} note={note} status={status} />
          {children}
        </div>
      </div>
    </div>
  );
}

/** One job at a time, and one line that says how the last one went. */
export function useBpWork(explain: (error: unknown) => string) {
  const t = useBpT();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const alive = useRef(true);
  const held = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = async (key: string, work: () => Promise<string | null>) => {
    if (held.current) return;
    held.current = true;
    setBusy(key);
    setMessage(null);
    let note: string | null;
    try {
      note = await work();
    } catch (error) {
      note = explain(error);
    }
    held.current = false;
    if (!alive.current) return;
    setMessage(note);
    setBusy(null);
  };
  return { busy, run, setMessage, status: busy ? (message ?? t("Working on it…")) : message };
}

export function BpField({
  index,
  group,
  ...field
}: {
  index: number;
  group?: boolean;
  label: string;
  value: string;
  placeholder: string;
  secret?: boolean;
  onChange: (next: string) => void;
  onSubmit?: () => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div data-bp-rail-row={index} className={group ? GROUP : undefined}>
      <BpOnboardField {...field} revealed={shown} onReveal={() => setShown((v) => !v)} />
    </div>
  );
}

export function BpPhoneChip({
  button,
}: {
  /** In Studio, as a pill beside BpsButton. */ button?: boolean;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const open = () => window.dispatchEvent(new CustomEvent("bp:phone-typing"));
  if (studio && button)
    return (
      <BpsButton
        icon={<Smartphone size={20} strokeWidth={2.1} />}
        restoreKey="room:phone"
        onSelect={open}
      >
        {t("Type on your phone")}
      </BpsButton>
    );
  return (
    <BpChip
      label={t("Type on your phone")}
      icon={<Smartphone size={18} strokeWidth={2.1} />}
      restoreKey="room:phone"
      onSelect={open}
    />
  );
}

/** A setting in a room: a switch when `on` is given, else the current choice. */
export function BpSetRow({
  index,
  restoreKey,
  name,
  note = "",
  on,
  value = "",
  onPress,
}: {
  index: number;
  restoreKey: string;
  name: string;
  note?: string;
  on?: boolean;
  value?: string;
  onPress: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  if (!studio)
    return (
      <BpActionRow
        index={index}
        restoreKey={restoreKey}
        name={name}
        note={note}
        action={on == null ? value : on ? t("On") : t("Off")}
        onPress={onPress}
      />
    );
  return (
    <div data-bp-rail-row={index} className="rounded-[var(--bp-r-md)] bg-[var(--bp-panel)]">
      <BpsSettingsRow
        title={name}
        description={note}
        on={on}
        value={on == null ? value : undefined}
        autofocus={index === 0}
        restoreKey={restoreKey}
        onSelect={onPress}
      />
    </div>
  );
}

/** Studio puts the title under a cover, so rows of covers stand further apart. */
export const BP_STUDIO_GAP = "clamp(22px,3.4vh,40px) var(--bp-track-gap)";

/** Grey covers while a grid is on its way. */
export function BpCoversLoading({ columns, square }: { columns: string; square?: boolean }) {
  const t = useBpT();
  return (
    <div
      role="status"
      aria-label={t("Loading…")}
      className="grid max-h-[64vh] overflow-hidden pt-[14px]"
      style={{ gridTemplateColumns: columns, gap: BP_STUDIO_GAP }}
    >
      {Array.from({ length: 16 }, (_, i) => (
        <BpsSkeleton
          key={i}
          className="w-full"
          style={{ aspectRatio: square ? "1 / 1" : "2 / 3" }}
        />
      ))}
    </div>
  );
}

/** Grey rows while a list is on its way. */
export function BpRowsLoading({ count = 4 }: { count?: number }) {
  const t = useBpT();
  return (
    <div
      role="status"
      aria-label={t("Loading…")}
      className="flex flex-col gap-[clamp(8px,1.1vh,15px)]"
    >
      {Array.from({ length: count }, (_, i) => (
        <BpsSkeleton key={i} className="h-[clamp(64px,8.6vh,104px)] w-full" />
      ))}
    </div>
  );
}

/** Words the ring can stand on, so a long page can be read to its end. */
export function BpTextRow({
  index,
  restoreKey,
  name,
  clamp,
  children,
}: {
  index: number;
  restoreKey: string;
  name?: string;
  clamp?: string;
  children: ReactNode;
}) {
  return (
    <div data-bp-row data-bp-rail-row={index} style={{ containIntrinsicSize: "auto 110px" }}>
      <div
        role="note"
        tabIndex={-1}
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-restore-key={restoreKey}
        className="flex w-full flex-col gap-[4px] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(16px,1.6vw,30px)] py-[clamp(10px,1.4vh,18px)] text-start"
      >
        {name && (
          <span className="text-[clamp(13px,1.8vh,21px)] font-semibold text-ink">{name}</span>
        )}
        <span
          dir="auto"
          className={`whitespace-pre-line break-words text-[clamp(13px,1.75vh,20px)] leading-[1.45] text-ink-muted [[data-bp-studio]_&]:text-[clamp(14.5px,2vh,22px)] ${clamp ?? ""}`}
        >
          {children}
        </span>
      </div>
    </div>
  );
}

export type BpPickOption = { value: string; label: string };

export function BpPick({
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  title: string;
  options: BpPickOption[];
  value: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  const studio = useBpStudio();
  const list = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const at = list.current?.querySelector<HTMLElement>("[aria-checked='true']");
    if (at) setBpFocus(at, { silent: true });
  }, []);
  if (studio)
    return (
      <BpsDialog title={title} onClose={onClose}>
        {options.map((option) => (
          <BpsMenuItem
            key={option.value}
            label={option.label}
            picked={option.value === value}
            autofocus={option.value === value}
            onSelect={() => {
              onClose();
              onPick(option.value);
            }}
          />
        ))}
      </BpsDialog>
    );
  return (
    <BpPanel title={title} onClose={onClose}>
      <div
        ref={list}
        role="radiogroup"
        aria-label={title}
        data-bp-scroll-y
        className="-mx-[14px] flex min-h-0 flex-col gap-[clamp(7px,0.9vh,13px)] overflow-y-auto px-[14px] py-[10px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            data-bp-focusable
            data-bp-chip
            onClick={() => {
              SFX.click();
              onClose();
              onPick(option.value);
            }}
            className={`flex min-h-[clamp(48px,5.8vh,70px)] shrink-0 items-center rounded-[var(--bp-r-sm)] border px-[clamp(16px,1.4vw,28px)] text-start text-[clamp(14px,1.95vh,23px)] font-bold text-ink ${
              option.value === value
                ? "border-transparent bg-[var(--bp-on)]"
                : "border-[var(--bp-edge-2)]"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </BpPanel>
  );
}

export function bpRootElement(): Element | null {
  return document.querySelector("[data-bp-root]");
}
