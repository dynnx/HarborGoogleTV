import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { SFX } from "@/lib/sfx";
import { QR_DARK, QR_LIGHT } from "@/lib/tv-handoff/handoff-qr";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { BpsDialog, BpsMenuItem, useBpStudio } from "../studio";
import { currentBpFocus, setBpFocus } from "../use-bp-focus";

export type BpAddonAction = {
  key: string;
  label: string;
  /** Left open so the same press can be repeated, as when moving up several places. */
  stay?: boolean;
  disabled?: boolean;
  run: () => void;
};

export function BpPanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const prev = currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"));
    const first = panel.current?.querySelector<HTMLElement>(
      "[data-bp-focusable]:not([data-bp-disabled])",
    );
    if (first) setBpFocus(first, { silent: true });
    const off = pushBpBack(() => {
      close.current();
      return true;
    });
    return () => {
      off();
      if (prev?.isConnected) setBpFocus(prev, { silent: true });
    };
  }, []);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={title}
      data-bp-dialog
      className="bp-dialog-scrim absolute inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_oklab,var(--bp-void)_78%,transparent)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_both] motion-reduce:[animation:none]"
    >
      <div className="flex max-h-[86vh] w-[min(88vw,680px)] flex-col gap-[clamp(12px,1.7vh,24px)] rounded-[var(--bp-r-lg)] bg-[var(--bp-panel)] [[data-bp-studio]_&]:rounded-[16px] [[data-bp-studio]_&]:bg-[var(--bp-panel-2)] p-[clamp(24px,2.8vw,44px)]">
        <h2 className="font-display text-[clamp(20px,2.9vh,35px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

const BUTTON =
  "bp-solid bp-act [[data-bp-studio]_&]:border-transparent flex h-[clamp(48px,5.8vh,70px)] shrink-0 items-center rounded-[var(--bp-r-sm)] border border-[var(--bp-edge-2)] px-[clamp(16px,1.4vw,28px)] text-start text-[clamp(14px,1.95vh,23px)] font-bold text-ink";

export function BpAddonActions({
  title,
  note,
  actions,
  onClose,
}: {
  title: string;
  note: string;
  actions: BpAddonAction[];
  onClose: () => void;
}) {
  const studio = useBpStudio();
  if (studio) {
    return (
      <BpsDialog title={title} description={<span role="status">{note}</span>} onClose={onClose}>
        {actions.map((action) => (
          <BpsMenuItem
            key={action.key}
            label={action.label}
            danger={action.key === "remove"}
            disabled={action.disabled}
            onSelect={() => {
              if (!action.stay) onClose();
              action.run();
            }}
          />
        ))}
      </BpsDialog>
    );
  }

  return (
    <BpPanel title={title} onClose={onClose}>
      <p role="status" className="text-[clamp(13px,1.8vh,21px)] leading-[1.45] text-ink-muted">
        {note}
      </p>
      <div className="flex flex-col gap-[clamp(7px,0.9vh,13px)]">
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            data-bp-focusable
            data-bp-chip
            data-bp-disabled={action.disabled ? "true" : undefined}
            aria-disabled={action.disabled || undefined}
            onClick={() => {
              if (action.disabled) return;
              SFX.click();
              if (!action.stay) onClose();
              action.run();
            }}
            className={`${BUTTON} ${action.disabled ? "opacity-45" : ""}`}
          >
            {action.label}
          </button>
        ))}
      </div>
    </BpPanel>
  );
}

/** Add-ons are configured on their own web page, which a remote cannot fill in. */
export function BpAddonSetup({
  name,
  url,
  onClose,
}: {
  name: string;
  url: string;
  onClose: () => void;
}) {
  const t = useBpT();
  const [png, setPng] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(url, {
      margin: 1,
      width: 420,
      errorCorrectionLevel: "M",
      color: { dark: QR_DARK, light: QR_LIGHT },
    })
      .then((data) => {
        if (alive) setPng(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <BpPanel title={t("Set up {name} on your phone", { name })} onClose={onClose}>
      <div className="flex items-center gap-[clamp(16px,2vw,36px)]">
        <div className="aspect-square w-[clamp(150px,26vh,290px)] shrink-0 overflow-hidden rounded-[var(--bp-r-sm)] bg-white">
          {png && <img src={png} alt={t("QR code")} className="h-full w-full" />}
        </div>
        <ol className="flex list-decimal flex-col gap-[clamp(8px,1.2vh,16px)] ps-[1.2em] text-[clamp(13.5px,1.9vh,22px)] leading-[1.4] text-ink-muted">
          <li>{t("Scan the code and choose your options.")}</li>
          <li>
            {t("Install it to the same Stremio account you use here, and it appears on this TV.")}
          </li>
          <li>{t("No account? Copy the link it gives you and add it under Add by link.")}</li>
        </ol>
      </div>
      <button
        type="button"
        data-bp-focusable
        data-bp-chip
        onClick={() => {
          SFX.close();
          onClose();
        }}
        className={`${BUTTON} justify-center`}
      >
        {t("Done")}
      </button>
    </BpPanel>
  );
}
