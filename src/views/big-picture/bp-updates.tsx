import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { HARBOR_DISCORD_INVITE } from "@/lib/config/endpoints";
import { SFX } from "@/lib/sfx";
import {
  checkForTvUpdate,
  prepareTvUpdate,
  setTvUpdateChannel,
  startTvUpdate,
  tvUpdateBusy,
  useTvUpdate,
} from "@/lib/tv-update/store";
import { openExternalUrlStrict } from "@/lib/window";
import { BODY, TITLE } from "./bp-connect-parts";
import { useBpT } from "./bp-i18n";
import { BpChip, BpChipRow } from "./bp-library-chips";
import { bpUpdateShare, bpUpdateStatus, bpUpdateVersion } from "./bp-update-text";
import {
  BpsButton,
  BpsButtonRow,
  BpsPageHeader,
  BpsProgress,
  BpsSegmentedPills,
  BpsSettingsGroup,
  BpsSettingsRow,
  useBpStudio,
} from "./studio";
import { setBpFocus } from "./use-bp-focus";

const TILE =
  "group flex w-full flex-col rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] px-[clamp(16px,1.5vw,28px)] py-[clamp(12px,1.6vh,20px)] text-start data-[bp-focus=true]:bg-[var(--bp-focus-face)]";
const TILE_LABEL = "truncate text-[clamp(20px,2.6vh,26px)] font-semibold leading-tight text-ink";
const TILE_DETAIL =
  "text-[clamp(15px,2vh,19px)] font-medium text-ink-subtle group-data-[bp-focus=true]:text-ink";
const LABEL =
  "pb-[clamp(6px,0.9vh,12px)] text-[clamp(13px,1.7vh,17px)] font-extrabold uppercase tracking-[0.06em] text-ink-subtle";

/** This page is the TV app's "about" page. The credit stays in English, like the licence it names. */
const BASED_ON =
  "Pier is based on Harbor by HarborCommunity (MIT license). It is not the official Harbor.";

const DISCORD_ADDRESS = HARBOR_DISCORD_INVITE.replace(/^https:\/\//, "");

/** Settings > Updates on the Google TV app: channel, version, Check now, Install. */
export function BpUpdates({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  const studio = useBpStudio();
  const s = useTvUpdate();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const busy = tvUpdateBusy(s);
  const checking = s.check.kind === "checking";
  const status = bpUpdateStatus(s, t);
  const canInstall = s.native && s.check.kind === "found" && !!s.update && !busy;

  useEffect(() => {
    void prepareTvUpdate();
    const el = bodyRef.current?.querySelector<HTMLElement>(
      '[data-bp-rail-row="1"] [aria-pressed="true"], [role="radio"][aria-checked="true"]',
    );
    if (el) setBpFocus(el, { silent: true });
  }, []);

  // Most TVs have no browser, so the address is always on screen too.
  const [noBrowser, setNoBrowser] = useState(false);
  const openDiscord = () => {
    void openExternalUrlStrict(HARBOR_DISCORD_INVITE).catch(() => setNoBrowser(true));
  };
  const discordDetail = noBrowser
    ? t("This TV has no browser. Type the address on your phone.")
    : t("Release notes, help from other people using Pier, and somewhere to send bugs.");

  const pick = (channel: "public" | "beta") => {
    if (channel === s.channel) return;
    setTvUpdateChannel(channel);
    void checkForTvUpdate(true);
  };

  if (studio) {
    const share = bpUpdateShare(s);
    return (
      <div ref={bodyRef} className="flex min-h-full flex-col gap-[clamp(16px,2.8vh,34px)]">
        <BpsButtonRow>
          <BpsButton
            icon={<ChevronLeft aria-hidden size={18} strokeWidth={2} className="dir-icon" />}
            onSelect={onBack}
          >
            {t("Settings")}
          </BpsButton>
        </BpsButtonRow>
        <BpsPageHeader
          title={t("Updates")}
          subtitle={t("This TV has Pier {version}.", { version: s.current })}
        />
        <section className="flex flex-col gap-[clamp(8px,1.3vh,14px)]">
          <h3 className="text-[clamp(16px,2.35vh,26px)] font-semibold leading-[1.35] text-ink">
            {t("Update channel")}
          </h3>
          <p className="text-[clamp(13.5px,1.95vh,21px)] leading-[1.45] text-ink-muted">
            {s.channel === "beta"
              ? t("Beta gets new things first, and they may have bugs.")
              : t("Public gets finished releases only.")}
          </p>
          <BpsSegmentedPills
            label={t("Update channel")}
            value={s.channel}
            onChange={pick}
            restoreKey="updates"
            tabs={[
              { id: "public", label: t("Public"), disabled: busy },
              { id: "beta", label: t("Beta"), disabled: busy },
            ]}
          />
        </section>
        <BpsSettingsGroup>
          <BpsSettingsRow
            title={t("Check now")}
            description={
              <span aria-live="polite">
                {status ?? t("Pier also checks by itself when it opens.")}
              </span>
            }
            disabled={checking || busy}
            restoreKey="updates:check"
            onSelect={() => void checkForTvUpdate(true)}
          />
          {s.update && (
            <BpsSettingsRow
              title={t("Install {version}", { version: bpUpdateVersion(s) })}
              description={
                s.native
                  ? t("Downloads in the background. Android asks you to confirm.")
                  : t("Updates install only in the TV app.")
              }
              disabled={!canInstall}
              restoreKey="updates:install"
              onSelect={startTvUpdate}
            />
          )}
        </BpsSettingsGroup>
        <BpsSettingsGroup>
          <BpsSettingsRow
            title={t("Pier on Discord")}
            description={<span aria-live="polite">{discordDetail}</span>}
            value={DISCORD_ADDRESS}
            restoreKey="updates:discord"
            onSelect={openDiscord}
          />
        </BpsSettingsGroup>
        {share !== null && <BpsProgress value={share} className="rounded-full" />}
        <p className="text-[clamp(13px,1.8vh,19px)] leading-[1.45] text-ink-subtle">{BASED_ON}</p>
      </div>
    );
  }

  return (
    <div ref={bodyRef} className="flex min-h-full flex-col gap-[clamp(14px,2.2vh,28px)]">
      <div className="flex flex-col gap-[clamp(4px,0.7vh,9px)]">
        <h2 className={TITLE}>{t("Updates")}</h2>
        <p className={`${BODY} max-w-[70ch] text-ink-subtle`}>
          {t("This TV has Pier {version}.", { version: s.current })}{" "}
          {s.channel === "beta"
            ? t("Beta gets new things first, and they may have bugs.")
            : t("Public gets finished releases only.")}
        </p>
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
        <div data-bp-rail-row="1" className="flex flex-col">
          <span aria-hidden className={LABEL}>
            {t("Update channel")}
          </span>
          <BpChipRow flush>
            <BpChip
              label={t("Public")}
              selected={s.channel === "public"}
              disabled={busy}
              restoreKey="updates:public"
              onSelect={() => pick("public")}
            />
            <BpChip
              label={t("Beta")}
              selected={s.channel === "beta"}
              disabled={busy}
              restoreKey="updates:beta"
              onSelect={() => pick("beta")}
            />
          </BpChipRow>
        </div>
        <div data-bp-rail-row="2">
          <button
            type="button"
            data-bp-focusable
            data-bp-tile="wide"
            data-bp-restore-key="updates:check"
            data-bp-disabled={checking || busy ? "true" : undefined}
            aria-disabled={checking || busy}
            onClick={() => {
              if (checking || busy) return;
              SFX.click();
              void checkForTvUpdate(true);
            }}
            className={TILE}
          >
            <span className={TILE_LABEL}>{t("Check now")}</span>
            <span aria-live="polite" className={TILE_DETAIL}>
              {status ?? t("Pier also checks by itself when it opens.")}
            </span>
          </button>
        </div>
        {s.update && (
          <div data-bp-rail-row="3">
            <button
              type="button"
              data-bp-focusable
              data-bp-tile="wide"
              data-bp-restore-key="updates:install"
              data-bp-disabled={canInstall ? undefined : "true"}
              aria-disabled={!canInstall}
              onClick={() => {
                if (!canInstall) return;
                SFX.click();
                startTvUpdate();
              }}
              className={TILE}
            >
              <span className={TILE_LABEL}>
                {t("Install {version}", { version: bpUpdateVersion(s) })}
              </span>
              <span className={TILE_DETAIL}>
                {s.native
                  ? t("Downloads in the background. Android asks you to confirm.")
                  : t("Updates install only in the TV app.")}
              </span>
            </button>
          </div>
        )}
        <div data-bp-rail-row="4">
          <button
            type="button"
            data-bp-focusable
            data-bp-tile="wide"
            data-bp-restore-key="updates:discord"
            onClick={() => {
              SFX.click();
              openDiscord();
            }}
            className={TILE}
          >
            <span className={TILE_LABEL}>{t("Pier on Discord")}</span>
            <span className={TILE_DETAIL}>{DISCORD_ADDRESS}</span>
            <span aria-live="polite" className={TILE_DETAIL}>
              {discordDetail}
            </span>
          </button>
        </div>
      </div>
      <p className="text-[clamp(13px,1.8vh,19px)] leading-[1.45] text-ink-subtle">{BASED_ON}</p>
    </div>
  );
}
