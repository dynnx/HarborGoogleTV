import { ChevronLeft, Laptop, Loader2, RefreshCw, Smartphone, Tv } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { harborPlay, harborSender, type HarborKind } from "@/lib/tv-link/harbors";
import { linkAvailable } from "@/lib/tv-link/port";
import {
  HARBOR_KINDS,
  useSendToHarbor,
  type SendToHarborOptions,
} from "@/lib/tv-link/use-send-to-harbor";

const ICONS: Record<HarborKind, typeof Tv> = {
  appletv: Tv,
  googletv: Tv,
  mac: Laptop,
  iphone: Smartphone,
};

/** "Play on another Harbor", above the cast devices. */
export function CastHarbors(props: SendToHarborOptions) {
  const usable = linkAvailable() && harborPlay(props.src, 0) !== null;
  return usable ? <HarborList {...props} /> : null;
}

function HarborList(props: SendToHarborOptions) {
  const t = useT();
  const [code, setCode] = useState("");
  const { harbors, looking, busy, target, asksCode, problem, look, pick, enterCode, back } =
    useSendToHarbor(props);

  const type = (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, 4);
    setCode(next);
    if (next.length === 4) void enterCode(next).finally(() => setCode(""));
  };

  return (
    <section
      aria-label={t("Play on another Harbor")}
      className="mb-2 flex flex-col gap-1 border-b border-edge-soft pb-2"
    >
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-ink">{t("Play on another Harbor")}</span>
        {!asksCode && (
          <button
            type="button"
            onClick={look}
            disabled={looking}
            aria-label={t("Scan again")}
            className="flex h-6 w-6 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-raised hover:text-ink"
          >
            <RefreshCw size={12} className={looking ? "animate-spin" : undefined} />
          </button>
        )}
      </div>
      {asksCode && target ? (
        <div className="flex flex-col gap-2 rounded-xl bg-canvas/40 px-3 py-2.5">
          <label htmlFor="harbor-code" className="text-[12px] text-ink-muted">
            {t("Type the code shown on {name}", { name: target.name })}
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={back}
              aria-label={t("Back")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-raised hover:text-ink"
            >
              <ChevronLeft size={15} className="rtl:rotate-180" />
            </button>
            <input
              id="harbor-code"
              autoFocus
              dir="ltr"
              value={code}
              readOnly={busy}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) => type(e.target.value)}
              className="h-9 w-32 rounded-md border border-edge-soft bg-canvas/60 text-center font-mono text-[19px] font-bold tracking-[0.3em] text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            {busy && <Loader2 size={14} className="animate-spin text-ink-subtle" />}
          </div>
        </div>
      ) : (
        harbors.map((harbor) => {
          const Icon = ICONS[harbor.kind];
          return (
            <button
              key={harbor.id}
              type="button"
              data-harbor
              onClick={() => void pick(harbor)}
              className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-start outline-none transition-colors hover:bg-canvas/65 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas/55 text-ink-muted">
                {busy && target?.id === harbor.id ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Icon size={17} strokeWidth={2.1} />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-medium text-ink">{harbor.name}</span>
                <span className="truncate text-[11px] text-ink-subtle">
                  {harborSender.paired(harbor)
                    ? t(HARBOR_KINDS[harbor.kind])
                    : `${t(HARBOR_KINDS[harbor.kind])} · ${t("asks for a code the first time")}`}
                </span>
              </span>
            </button>
          );
        })
      )}
      {problem && (
        <p role="alert" className="px-1 text-[12px] leading-snug text-rose-200">
          {t(problem, { name: target?.name ?? "Harbor" })}
        </p>
      )}
      {!asksCode && harbors.length === 0 && (
        <p role="status" className="px-1 pb-1 text-[12px] leading-snug text-ink-muted">
          {looking
            ? t("Looking for other Harbors…")
            : t(
                "No other Harbor is open on this Wi-Fi. Open Harbor on the other device. On a computer, also let other devices find it in Settings, Remotes.",
              )}
        </p>
      )}
    </section>
  );
}
