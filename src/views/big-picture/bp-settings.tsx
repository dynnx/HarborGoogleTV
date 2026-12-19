import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LogOut } from "lucide-react";
import { ServiceLogo } from "@/components/service-logo";
import { exitBigPicture, goBigPictureTab } from "@/lib/big-picture";
import { usePlaylists } from "@/lib/iptv/playlists-store";
import { useActiveKid, useProfiles } from "@/lib/profiles";
import type { StreamingService } from "@/lib/settings";
import {
  getSportsConsentServerSnapshot,
  getSportsConsentSnapshot,
  resetSportsConsent,
  subscribeSportsConsent,
} from "@/lib/sports/consent";
import { SFX } from "@/lib/sfx";
import { useBpT } from "./bp-i18n";
import { pushBpBack } from "./bp-back";
import { setBpFocus } from "./use-bp-focus";
import { BpConnect } from "./bp-connect";
import { BpDebrid, bpDebridConnected } from "./bp-debrid";
import { BpLiveSetup } from "./bp-live-setup";
import { BpUpdates } from "./bp-updates";
import { BpSublingSync, BpSublingWords } from "./subling/bp-subling-panes";
import { useBpOnboardFacts } from "./onboarding/use-bp-onboard-facts";
import {
  bpConnectedNames,
  bpSettingsCategories,
  bpSettingsControls,
  type BpCatId,
  type BpControl,
  type BpPane,
} from "./bp-settings-catalog";
import { useBpSettingsWriter } from "./bp-settings-commit";
import { BpSettingsPreview } from "./bp-settings-pane";
import { BpSettingsStudio, bpStudioRowKey } from "./bp-settings-studio";
import { useBpStudio } from "./studio";
import {
  BP_CAT_ICON,
  BP_ROW_ICON,
  BP_SUB_SIZE_PX,
  bpIsToggle,
  bpMultiValue,
  BpSettingsAvatar,
  BpSettingsHeading,
  BpSettingsRow,
} from "./bp-settings-parts";

// Laid out like the Apple TV app's settings: one overview of every category,
// two to a line under small group labels, each showing its current value; a
// category opens as its own page of rows, and a row with several choices opens
// a list of them with a checkmark on the current one. On/Off rows flip in place.
type View =
  | { at: "root"; cat: BpCatId }
  | { at: "cat"; cat: BpCatId }
  | { at: "pick"; cat: BpCatId; id: string }
  | { at: "pane"; cat: BpCatId; pane: BpPane };

const GROUPS: { title: string; cats: BpCatId[] }[] = [
  { title: "Sources", cats: ["setup", "services"] },
  { title: "Watching", cats: ["picture", "playback", "subtitles", "subling", "language"] },
  { title: "General", cats: ["home", "appearance", "interface"] },
];

const SUB_PAGE =
  "mx-auto flex h-full w-full max-w-[min(86vw,1180px)] flex-col overflow-y-auto px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[var(--bp-page-top)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

// The ring is kept in the middle of the page (data-bp-center), so the last rows
// scroll up out from under the hint bar instead of sitting behind it.
const PAGE =
  "h-full w-full overflow-y-auto px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[var(--bp-page-top)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const TITLE = "text-[clamp(30px,6vh,72px)] font-bold leading-tight tracking-tight text-ink";

const LIST = "flex w-full max-w-[min(100%,1240px)] flex-col gap-[clamp(8px,1.3vh,14px)]";

function viewKey(view: View): string {
  if (view.at === "root") return "root";
  if (view.at === "cat") return `cat:${view.cat}`;
  if (view.at === "pick") return `pick:${view.cat}:${view.id}`;
  return `pane:${view.pane}`;
}

export function BpSettings() {
  const t = useBpT();
  const studio = useBpStudio();
  const facts = useBpOnboardFacts();
  const playlists = usePlaylists();
  const { activeProfile } = useProfiles();
  const kid = useActiveKid() !== null;
  const { settings, overscan, commit, auditionSound } = useBpSettingsWriter();
  const [view, setView] = useState<View>({ at: "root", cat: "setup" });
  const pageRef = useRef<HTMLDivElement | null>(null);
  // The row the ring goes back to when a page closes: the category, control or
  // pane that opened it, so Back never drops the viewer at the top of the list.
  const returnTo = useRef<string | null>(null);
  const soundRef = useRef(settings.bigPictureSound);
  soundRef.current = settings.bigPictureSound;

  const consent = useSyncExternalStore(
    subscribeSportsConsent,
    getSportsConsentSnapshot,
    getSportsConsentServerSnapshot,
  );
  const connected = bpConnectedNames(facts);
  const debrids = bpDebridConnected(settings);
  const categories = bpSettingsCategories(settings, t, overscan, connected, studio);
  const sportsShown = consent.status !== "declined";

  // Kids profiles always look like Harbor classic, so a theme picked here would do nothing.
  const controlsOf = (cat: BpCatId): BpControl[] =>
    bpSettingsControls(cat, settings, t, overscan, sportsShown, studio).filter(
      (c) => !kid || !("id" in c) || c.id !== "theme",
    );

  const go = useCallback((next: View, focus: string | null = null) => {
    returnTo.current = focus;
    setView(next);
  }, []);

  const back = useCallback((): boolean => {
    if (view.at === "root") return false;
    if (view.at === "cat") go({ at: "root", cat: view.cat }, `cat:${view.cat}`);
    else if (view.at === "pick") go({ at: "cat", cat: view.cat }, view.id);
    else go({ at: "cat", cat: view.cat }, view.pane);
    return true;
  }, [view, go]);

  useEffect(() => pushBpBack(back), [back]);

  // A page that swaps its contents in place would leave the ring on an unmounted
  // row and the screen dead until the next press, so every change of page moves
  // it. The first render leaves it alone: the sidebar may still hold it, and the
  // seed pass picks data-bp-autofocus when the viewer steps in.
  const key = viewKey(view);
  const shownKey = useRef(key);
  useEffect(() => {
    if (shownKey.current === key) return;
    shownKey.current = key;
    const page = pageRef.current;
    if (!page) return;
    page.scrollTop = 0;
    const want = returnTo.current;
    returnTo.current = null;
    const el =
      (want
        ? page.querySelector<HTMLElement>(
            `[data-bp-settings-key="${CSS.escape(want)}"],[data-bp-restore-key="${CSS.escape(bpStudioRowKey(want))}"]`,
          )
        : null) ??
      page.querySelector<HTMLElement>("[data-bp-autofocus='true']") ??
      page.querySelector<HTMLElement>("[data-bp-scroll-y]:not([inert]) [data-bp-focusable]") ??
      page.querySelector<HTMLElement>("[data-bp-focusable]");
    if (el) setBpFocus(el, { silent: true });
  }, [key]);

  // Auditioning moves the live SFX theme without committing it, so walking away
  // from the sound list would otherwise leave the session playing a pack the
  // settings do not name until the next restart.
  const auditioning = view.at === "pick" && view.id === "sound";
  useEffect(() => {
    if (!auditioning) return;
    return () => SFX.setTheme(soundRef.current);
  }, [auditioning]);

  const leave = useCallback(() => {
    SFX.close();
    exitBigPicture();
  }, []);

  const reviewSportsNotice = useCallback(() => {
    resetSportsConsent();
    goBigPictureTab("sports");
  }, []);

  const detailOf = (control: BpControl): string => {
    if (control.kind !== "push") return "";
    if (control.pane === "connect" && connected.length > 0)
      return t("Connected: {list}", { list: connected.join(", ") });
    if (control.pane === "debrid" && debrids.length > 0)
      return t("Connected: {list}", { list: debrids.join(", ") });
    if (control.pane === "live" && playlists.length > 0)
      return t("{count} added", { count: playlists.length });
    return control.detail;
  };

  if (view.at === "pane") {
    const done = () => go({ at: "cat", cat: view.cat }, view.pane);
    return (
      // Back belongs to the pane, not to this page. Owning it here put it in a
      // different rail parent than the pane's indexed rows, so Down out of it
      // fell to spatial nav instead of stepping the rail.
      <div ref={pageRef} data-bp-scroll-y className={SUB_PAGE}>
        {view.pane === "connect" ? (
          <BpConnect onBack={done} />
        ) : view.pane === "debrid" ? (
          <BpDebrid onBack={done} />
        ) : view.pane === "updates" ? (
          <BpUpdates onBack={done} />
        ) : view.pane === "subling-words" ? (
          <BpSublingWords onBack={done} />
        ) : view.pane === "subling-sync" ? (
          <BpSublingSync onBack={done} />
        ) : (
          <BpLiveSetup onDone={done} onBack={done} />
        )}
      </div>
    );
  }

  if (studio) {
    const cat = view.cat;
    return (
      <BpSettingsStudio
        pageRef={pageRef}
        view={view}
        groups={GROUPS}
        categories={categories}
        controls={controlsOf(cat)}
        name={activeProfile?.name ?? ""}
        settings={settings}
        overscan={overscan}
        t={t}
        detailOf={detailOf}
        onShow={(next) => {
          if (view.at === "root" && next !== cat) setView({ at: "root", cat: next });
        }}
        onOpen={(next) => go({ at: "cat", cat: next })}
        onPick={(id) => go({ at: "pick", cat, id })}
        onPane={(pane) => go({ at: "pane", cat, pane })}
        onLeaveColumn={() => go({ at: "root", cat }, `cat:${cat}`)}
        onCommit={(id, value, done) => {
          commit(id, value);
          if (done) go({ at: "cat", cat }, id);
        }}
        onAudition={auditionSound}
        onAction={(id) => (id === "leave" ? leave() : reviewSportsNotice())}
      />
    );
  }

  let body;
  if (view.at === "root") {
    const name = activeProfile?.name ?? "";
    body = (
      <div className="flex flex-col gap-[clamp(18px,3.4vh,40px)]">
        <div className="flex items-center gap-[clamp(16px,2vw,32px)]">
          <div className="flex min-w-0 flex-1 flex-col gap-[clamp(4px,0.6vh,8px)]">
            <h2 className={TITLE}>{t("Settings")}</h2>
            {name && (
              <p className="text-[clamp(14px,2.4vh,28px)] leading-snug text-ink-muted">
                {t("Everything here is saved for {name}.", { name })}
              </p>
            )}
          </div>
          <BpSettingsAvatar
            name={name}
            color={activeProfile?.color ?? ""}
            avatar={activeProfile?.avatar ?? null}
          />
        </div>
        {GROUPS.map((group, g) => (
          <section key={group.title} className="flex flex-col gap-[clamp(8px,1.3vh,14px)]">
            <BpSettingsHeading>{t(group.title)}</BpSettingsHeading>
            <div className="grid grid-cols-2 gap-x-[clamp(12px,1.3vw,24px)] gap-y-[clamp(8px,1.3vh,14px)]">
              {group.cats.map((id, i) => {
                const c = categories.find((entry) => entry.id === id);
                if (!c) return null;
                const Icon = BP_CAT_ICON[id];
                return (
                  <BpSettingsRow
                    key={id}
                    settingsKey={`cat:${id}`}
                    lead={<Icon aria-hidden strokeWidth={1.9} className={BP_ROW_ICON} />}
                    title={c.label}
                    value={c.summary}
                    chevron
                    autofocus={g === 0 && i === 0}
                    onPress={() => go({ at: "cat", cat: id })}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  } else {
    const cat = view.cat;
    const controls = controlsOf(cat);
    const label = categories.find((c) => c.id === cat)?.label ?? "";

    if (view.at === "pick") {
      const control = controls.find((c) => c.id === view.id);
      body = (
        <div className="flex flex-col gap-[clamp(14px,2.6vh,30px)]">
          <h2 className={TITLE}>{control?.label ?? label}</h2>
          <div className={LIST}>
            {control?.kind === "options" &&
              control.options.map((o) => (
                <BpSettingsRow
                  key={o.value}
                  settingsKey={`opt:${o.value}`}
                  lead={
                    control.letter ? (
                      <span
                        aria-hidden
                        className="font-bold leading-none"
                        style={{ fontSize: BP_SUB_SIZE_PX[o.value] ?? "19px" }}
                      >
                        A
                      </span>
                    ) : undefined
                  }
                  title={o.label}
                  checked={o.value === control.value}
                  autofocus={o.value === control.value}
                  onFocus={control.id === "sound" ? () => auditionSound(o.value) : undefined}
                  onPress={() => {
                    commit(control.id, o.value);
                    go({ at: "cat", cat }, control.id);
                  }}
                />
              ))}
            {control?.kind === "multi" &&
              control.items.map((item, i) => (
                <BpSettingsRow
                  key={item.value}
                  settingsKey={`opt:${item.value}`}
                  lead={
                    control.render === "logo" ? (
                      <ServiceLogo service={item.value as StreamingService} height={22} />
                    ) : undefined
                  }
                  title={item.label}
                  badge={
                    item.on && item.rank > 0 ? (
                      <span className="flex h-[clamp(20px,2.8vh,30px)] min-w-[clamp(20px,2.8vh,30px)] shrink-0 items-center justify-center rounded-full bg-ink px-[6px] text-[clamp(11px,1.6vh,16px)] font-bold text-canvas group-data-[bp-focus=true]:bg-canvas group-data-[bp-focus=true]:text-ink">
                        {item.rank}
                      </span>
                    ) : undefined
                  }
                  checked={item.on}
                  autofocus={i === 0}
                  onPress={() => commit(control.id, item.value)}
                />
              ))}
          </div>
        </div>
      );
    } else {
      body = (
        <div className="flex flex-col gap-[clamp(14px,2.6vh,30px)]">
          <h2 className={TITLE}>{label}</h2>
          <BpSettingsPreview cat={cat} s={settings} t={t} overscan={overscan} />
          <div className={LIST}>
            {controls.map((control, i) => {
              const first = i === 0;
              if (control.kind === "options") {
                const current = control.options.find((o) => o.value === control.value);
                if (bpIsToggle(control)) {
                  return (
                    <BpSettingsRow
                      key={control.id}
                      settingsKey={control.id}
                      title={control.label}
                      value={current?.label ?? ""}
                      autofocus={first}
                      onPress={() => commit(control.id, control.value === "on" ? "off" : "on")}
                    />
                  );
                }
                return (
                  <BpSettingsRow
                    key={control.id}
                    settingsKey={control.id}
                    title={control.label}
                    value={current?.label ?? control.value}
                    chevron
                    autofocus={first}
                    onPress={() => go({ at: "pick", cat, id: control.id })}
                  />
                );
              }
              if (control.kind === "multi") {
                const value = bpMultiValue(control, t);
                return (
                  <BpSettingsRow
                    key={control.id}
                    settingsKey={control.id}
                    title={control.label}
                    value={value}
                    chevron
                    autofocus={first}
                    onPress={() => go({ at: "pick", cat, id: control.id })}
                  />
                );
              }
              if (control.kind === "push") {
                const detail = detailOf(control);
                return (
                  <BpSettingsRow
                    key={control.id}
                    settingsKey={control.pane}
                    title={control.label}
                    detail={detail}
                    chevron
                    autofocus={first}
                    onPress={() => go({ at: "pane", cat, pane: control.pane })}
                  />
                );
              }
              const leaving = control.id === "leave";
              return (
                <BpSettingsRow
                  key={control.id}
                  settingsKey={control.id}
                  lead={
                    leaving ? (
                      <LogOut aria-hidden strokeWidth={2} className={BP_ROW_ICON} />
                    ) : undefined
                  }
                  title={control.label}
                  chevron={!leaving}
                  autofocus={first}
                  onPress={leaving ? leave : reviewSportsNotice}
                />
              );
            })}
          </div>
        </div>
      );
    }
  }

  return (
    <div ref={pageRef} data-bp-scroll-y data-bp-center className={PAGE}>
      {body}
    </div>
  );
}
