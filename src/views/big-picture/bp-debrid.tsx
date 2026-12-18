import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Circle, CircleCheck } from "lucide-react";
import { buildDebridClients, type DebridKeys } from "@/lib/debrid/registry";
import type { Account, DebridResult } from "@/lib/debrid/types";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "./bp-back";
import { BODY, TITLE } from "./bp-connect-parts";
import { useBpT } from "./bp-i18n";
import { BpOnboardField } from "./onboarding/bp-onboard-field";
import { BpsButton, BpsButtonRow, BpsPageHeader, BpsSettingsRow, useBpStudio } from "./studio";
import { setBpFocus } from "./use-bp-focus";

type Service = { key: keyof DebridKeys; name: string; page: string };

const BP_DEBRID_SERVICES: readonly Service[] = [
  { key: "rdKey", name: "Real-Debrid", page: "real-debrid.com/apitoken" },
  { key: "tbKey", name: "TorBox", page: "torbox.app/settings" },
  { key: "adKey", name: "AllDebrid", page: "alldebrid.com/apikeys" },
  { key: "pmKey", name: "Premiumize", page: "premiumize.me/account" },
  { key: "dlKey", name: "Debrid-Link", page: "debrid-link.com/webapp/apikey" },
];

const NO_KEYS: DebridKeys = { rdKey: "", tbKey: "", adKey: "", pmKey: "", dlKey: "" };

const STUDIO_BODY =
  "-mt-[8px] max-w-[70ch] text-[clamp(14.5px,2.05vh,22px)] leading-[1.5] text-ink-muted";

type Status =
  | { kind: "checking" }
  | { kind: "ok"; account: Account }
  | { kind: "rejected" }
  | { kind: "unreachable" };

export function bpDebridConnected(keys: DebridKeys): string[] {
  return BP_DEBRID_SERVICES.filter((s) => keys[s.key].trim()).map((s) => s.name);
}

async function checkKey(service: Service, key: string, signal: AbortSignal): Promise<Status> {
  const [client] = buildDebridClients({ ...NO_KEYS, [service.key]: key });
  let result: DebridResult<Account>;
  try {
    result = await client.account(signal);
  } catch {
    return { kind: "unreachable" };
  }
  if (result.ok) return { kind: "ok", account: result.data };
  // No answer from the service says nothing about the key.
  return result.status === 0 || result.status >= 500
    ? { kind: "unreachable" }
    : { kind: "rejected" };
}

/**
 * Debrid keys, on the TV itself. The TV app has no other settings surface, so
 * without this page torrent results could only play through the on-device engine.
 */
export function BpDebrid({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  const studio = useBpStudio();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState<Service | null>(null);
  const [status, setStatus] = useState<Partial<Record<keyof DebridKeys, Status>>>({});
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const lastRef = useRef<keyof DebridKeys | null>(null);

  // Saved keys only: a key typed here is checked before it is saved.
  useEffect(() => {
    const stop = new AbortController();
    for (const service of BP_DEBRID_SERVICES) {
      const key = settings[service.key].trim();
      if (!key) continue;
      void checkKey(service, key, stop.signal).then((next) => {
        if (!stop.signal.aborted) setStatus((s) => ({ ...s, [service.key]: next }));
      });
    }
    return () => stop.abort();
    // Once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    return pushBpBack(() => {
      setOpen(null);
      return true;
    });
  }, [open]);

  // The page swaps its contents in place, so the ring is moved along with it.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const el =
      (!open &&
        body.querySelector<HTMLElement>(`[data-bp-restore-key="debrid:${lastRef.current}"]`)) ||
      body.querySelector<HTMLElement>(open ? "input[data-bp-focusable]" : "[data-bp-focusable]");
    if (el) setBpFocus(el, { silent: true });
  }, [open]);

  const describe = (service: Service): string => {
    if (!settings[service.key].trim()) return t("Not connected");
    const at = status[service.key];
    if (!at || at.kind === "checking") return t("Checking…");
    if (at.kind === "rejected") return t("{name} did not accept this key.", { name: service.name });
    if (at.kind === "unreachable") return t("Could not reach {name}.", { name: service.name });
    const who = at.account.username ?? at.account.email;
    const until = at.account.premiumUntil;
    const plan = !at.account.premium
      ? t("Free account: streaming needs premium")
      : until
        ? t("Premium until {date}", { date: new Date(until * 1000).toLocaleDateString() })
        : t("Premium");
    return who ? `${who} · ${plan}` : plan;
  };

  const intro = t(
    "A debrid service downloads torrents on its own servers and hands Harbor a normal video link. Pick yours and add its key.",
  );

  const openService = (service: Service) => {
    lastRef.current = service.key;
    setOpen(service);
  };

  return (
    <div ref={bodyRef} className="flex min-h-full flex-col gap-[clamp(14px,2.2vh,28px)]">
      {open ? (
        <BpDebridKey
          service={open}
          saved={settings[open.key]}
          onBack={() => setOpen(null)}
          onSave={(key, next) => {
            update({ [open.key]: key });
            setStatus((s) => ({ ...s, [open.key]: next }));
            setOpen(null);
          }}
        />
      ) : studio ? (
        <>
          <BpsPageHeader title={t("Debrid services")} />
          <p className={STUDIO_BODY}>{intro}</p>
          {/* The rows stay next to each other: up and down steps through this parent. */}
          <div className="flex flex-col">
            <div data-bp-rail-row="0" className="mb-[clamp(14px,2.2vh,28px)] flex">
              <BpsButton icon={<ChevronLeft size={20} className="dir-icon" />} onSelect={onBack}>
                {t("Settings")}
              </BpsButton>
            </div>
            {BP_DEBRID_SERVICES.map((service, i) => (
              <div
                key={service.key}
                data-bp-rail-row={String(i + 1)}
                className={`bg-[var(--bp-panel)] px-[6px] pb-[2px] ${i === 0 ? "rounded-t-[12px] pt-[6px]" : ""} ${
                  i === BP_DEBRID_SERVICES.length - 1 ? "rounded-b-[12px] pb-[6px]" : ""
                }`}
              >
                <BpsSettingsRow
                  title={service.name}
                  description={describe(service)}
                  icon={
                    settings[service.key].trim() ? (
                      <CircleCheck size={22} strokeWidth={2.1} />
                    ) : (
                      <Circle size={22} strokeWidth={2} className="text-ink-muted" />
                    )
                  }
                  restoreKey={`debrid:${service.key}`}
                  onSelect={() => openService(service)}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-[clamp(4px,0.7vh,9px)]">
            <h2 className={TITLE}>{t("Debrid services")}</h2>
            <p className={`${BODY} max-w-[70ch] text-ink-subtle`}>{intro}</p>
          </div>
          <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
            <div data-bp-rail-row="0">
              <button
                type="button"
                data-bp-focusable
                data-bp-chip
                onClick={() => {
                  SFX.close();
                  onBack();
                }}
                className="flex h-[clamp(48px,7vh,68px)] items-center gap-[clamp(7px,0.7vw,12px)] rounded-[var(--bp-r-md)] border border-[var(--bp-edge-2)] px-[clamp(16px,1.5vw,28px)] text-[clamp(17px,2.2vh,22px)] font-bold text-ink"
              >
                <ChevronLeft size={20} strokeWidth={2.4} />
                {t("Settings")}
              </button>
            </div>
            {BP_DEBRID_SERVICES.map((service, i) => {
              const on = !!settings[service.key].trim();
              return (
                <div key={service.key} data-bp-rail-row={String(i + 1)}>
                  <button
                    type="button"
                    data-bp-focusable
                    data-bp-tile="wide"
                    data-bp-restore-key={`debrid:${service.key}`}
                    onClick={() => {
                      SFX.open();
                      openService(service);
                    }}
                    className="group flex w-full items-center gap-[clamp(13px,1.2vw,22px)] rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] px-[clamp(16px,1.5vw,28px)] py-[clamp(12px,1.6vh,20px)] text-start data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
                  >
                    <span
                      className="h-[14px] w-[14px] shrink-0 rounded-full"
                      style={{ background: on ? "var(--bp-live)" : "var(--bp-edge-2)" }}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[clamp(20px,2.6vh,26px)] font-semibold leading-tight text-ink">
                        {service.name}
                      </span>
                      <span className="truncate text-[clamp(15px,2vh,19px)] font-medium text-ink-subtle group-data-[bp-focus=true]:text-ink">
                        {describe(service)}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function BpDebridKey({
  service,
  saved,
  onBack,
  onSave,
}: {
  service: Service;
  saved: string;
  onBack: () => void;
  onSave: (key: string, status: Status) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [draft, setDraft] = useState("");
  const [reveal, setReveal] = useState(false);
  const [check, setCheck] = useState<Status | null>(null);
  const stopRef = useRef<AbortController | null>(null);
  useEffect(() => () => stopRef.current?.abort(), []);

  const key = draft.trim();
  const busy = check?.kind === "checking";

  const save = async () => {
    if (!key || busy) return;
    const stop = new AbortController();
    stopRef.current = stop;
    setCheck({ kind: "checking" });
    const next = await checkKey(service, key, stop.signal);
    if (stop.signal.aborted) return;
    if (next.kind === "ok") onSave(key, next);
    else setCheck(next);
  };

  const note = busy
    ? t("Checking…")
    : check?.kind === "rejected"
      ? t("{name} did not accept this key.", { name: service.name })
      : check?.kind === "unreachable"
        ? t("Could not reach {name}.", { name: service.name })
        : t("Press OK on the field to type, or use the Harbor remote on your phone.");

  const howTo = t("On your phone or computer, sign in and copy the key from {page}", {
    page: service.page,
  });
  const submit = () => {
    if (!key || busy) return;
    SFX.click();
    void save();
  };
  const field = (
    <BpOnboardField
      label={t("API key")}
      value={draft}
      placeholder={saved ? t("Replace the saved key") : ""}
      secret
      revealed={reveal}
      onReveal={() => setReveal((r) => !r)}
      active={draft.length > 0}
      onChange={(v) => {
        stopRef.current?.abort();
        setCheck(null);
        setDraft(v);
      }}
      onSubmit={submit}
    />
  );
  const remove = () => onSave("", { kind: "checking" });

  if (studio) {
    const failed = check?.kind === "rejected" || check?.kind === "unreachable";
    return (
      <>
        <BpsPageHeader title={service.name} />
        <p className={STUDIO_BODY}>{howTo}</p>
        <div className="flex flex-col gap-[clamp(16px,2.6vh,32px)]">
          <div data-bp-rail-row="0" className="max-w-[min(100%,860px)]">
            {field}
          </div>
          <div data-bp-rail-row="1">
            <BpsButtonRow>
              <BpsButton tone="primary" disabled={!key || busy} onSelect={() => void save()}>
                {t("Save key")}
              </BpsButton>
              <BpsButton onSelect={onBack}>{t("Cancel")}</BpsButton>
              {saved && (
                <BpsButton tone="danger" onSelect={remove}>
                  {t("Remove key")}
                </BpsButton>
              )}
            </BpsButtonRow>
          </div>
          <p
            role="status"
            className={`text-[clamp(14.5px,2.05vh,22px)] leading-[1.5] ${failed ? "text-danger" : "text-ink-muted"}`}
          >
            {note}
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-[clamp(4px,0.7vh,9px)]">
        <h2 className={TITLE}>{service.name}</h2>
        <p className={`${BODY} max-w-[70ch] text-ink-subtle`}>{howTo}</p>
      </div>
      <div className="flex flex-col gap-[clamp(14px,2vh,24px)]">
        <div data-bp-rail-row="0" className="max-w-[min(100%,860px)]">
          {field}
        </div>
        <div
          data-bp-row
          data-bp-rail-row="1"
          className="flex items-center gap-[clamp(10px,1vw,18px)]"
        >
          <BpDebridAction label={t("Save key")} disabled={!key || busy} onPress={submit} />
          <BpDebridAction label={t("Cancel")} onPress={onBack} />
          {saved && <BpDebridAction label={t("Remove key")} onPress={remove} />}
        </div>
        <span role="status" className={`${BODY} text-ink-subtle`}>
          {note}
        </span>
      </div>
    </>
  );
}

function BpDebridAction({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-chip
      data-bp-disabled={disabled ? "true" : undefined}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onPress();
      }}
      className={`flex h-[clamp(56px,7vh,72px)] shrink-0 items-center rounded-[var(--bp-r-md)] border border-[var(--bp-edge-2)] px-[clamp(20px,2vw,38px)] text-[clamp(17px,2.3vh,22px)] font-semibold ${
        disabled ? "bg-[var(--bp-panel)] text-ink-subtle" : "bg-[var(--bp-glass)] text-ink"
      }`}
    >
      {label}
    </button>
  );
}
