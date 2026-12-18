import { useState } from "react";
import { createPortal } from "react-dom";
import { Puzzle } from "lucide-react";
import { resolveAddonLogo } from "@/components/addon-logo";
import { isAddonEnabled } from "@/lib/addon-store";
import { addonDescriptionText } from "@/lib/addons-store/describe";
import type { ResolvedAddon } from "@/lib/addons-store/store";
import { useCategories } from "@/lib/providers/stremio-addons";
import { BODY, TITLE } from "../bp-connect-parts";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { BpsButton, BpsEmptyState, BpsSkeleton, useBpStudio } from "../studio";
import { setBpFocus } from "../use-bp-focus";
import { BpAddonActions, BpAddonSetup, type BpAddonAction } from "./bp-addon-dialogs";
import { BpAddonRow } from "./bp-addon-row";
import { useBpAddonDirectory } from "./use-bp-addon-directory";
import { useBpAddonManager } from "./use-bp-addon-manager";

const INSTALLED = "installed";
const LINK = "link";
const NOTE = "text-[clamp(13px,1.8vh,21px)] text-ink-subtle";

// Their pages belong to upstream's adult toggle, which this screen does not offer.
const HIDDEN_CATEGORIES = new Set(["nsfw", "adult"]);

// The directory names its categories in lower case.
const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

// The button pressed is about to go, so the pane's own pill takes the cursor first.
function focusPane(id: string) {
  const pill = document.querySelector<HTMLElement>(
    `[data-bp-root] [data-bp-restore-key="addons-pane:${id}"]`,
  );
  if (pill) setBpFocus(pill, { silent: true });
}

function LoadingRows() {
  return (
    <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
      {Array.from({ length: 5 }, (_, i) => (
        <BpsSkeleton key={i} className="h-[clamp(68px,8.6vh,104px)] w-full" />
      ))}
    </div>
  );
}

export function BpAddonManager() {
  const t = useBpT();
  const studio = useBpStudio();
  const manager = useBpAddonManager();
  const categories = useCategories();
  const [pane, setPane] = useState<string>(INSTALLED);
  const [link, setLink] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ResolvedAddon | null>(null);
  const browsing = pane !== INSTALLED && pane !== LINK;
  const directory = useBpAddonDirectory(browsing ? pane : null);
  const quiet = studio && browsing && directory.addons.length === 0;
  const root = document.querySelector("[data-bp-root]");
  const { installed, installedIds, busy } = manager;

  const nameOf = (addon: ResolvedAddon) =>
    addon.manifest?.name ?? addon.curated?.id ?? t("Untitled addon");
  const idOf = (addon: ResolvedAddon) => addon.manifest?.id ?? addon.transportUrl;

  const panes: Array<{ id: string; label: string; count?: number }> = [
    { id: INSTALLED, label: t("Installed"), count: installed.length },
    { id: LINK, label: t("Add by link") },
    { id: "top", label: t("Top rated") },
    { id: "rising", label: t("Top rising") },
    { id: "new", label: t("Just added") },
    ...categories
      .filter((category) => !HIDDEN_CATEGORIES.has(category.slug))
      .map((category) => ({ id: category.slug, label: t(titled(category.name)) })),
  ];

  const at = installed.findIndex((addon) => addon.transportUrl === open);
  const chosen = at < 0 ? null : installed[at];
  const actionsFor = (addon: ResolvedAddon): BpAddonAction[] => {
    const url = addon.transportUrl;
    const actions: BpAddonAction[] = [
      {
        key: "up",
        label: t("Move up"),
        stay: true,
        disabled: at === 0,
        run: () => manager.move(url, at - 1),
      },
      {
        key: "down",
        label: t("Move down"),
        stay: true,
        disabled: at === installed.length - 1,
        run: () => manager.move(url, at + 1),
      },
      {
        key: "toggle",
        label: isAddonEnabled(url) ? t("Turn off") : t("Turn on"),
        stay: true,
        run: () => manager.toggle(url),
      },
    ];
    if (addon.manifest?.behaviorHints?.configurable) {
      actions.push({
        key: "setup",
        label: t("Change its settings"),
        run: () => manager.openSetup(nameOf(addon), url),
      });
    }
    actions.push({ key: "remove", label: t("Remove"), run: () => setRemoving(addon) });
    return actions;
  };

  const status = busy ? t("Working on it…") : manager.message;

  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <div className="flex flex-col gap-[6px]">
            <h1 className={TITLE}>{t("Add-ons")}</h1>
            <p className={`${BODY} max-w-[72ch] text-ink-subtle`}>
              {t(
                "Add-ons bring catalogs, streams and subtitles. Harbor asks them in the order below, so keep the ones you trust at the top.",
              )}
            </p>
            <p
              role="status"
              className="min-h-[1.5em] text-[clamp(13px,1.8vh,21px)] font-semibold text-ink"
            >
              {status}
            </p>
          </div>

          <div data-bp-rail-row={0} className="[[data-bp-studio]_&]:pb-[clamp(8px,1.4vh,16px)]">
            <BpChipRow>
              {panes.map((one) => (
                <BpChip
                  key={one.id}
                  label={one.label}
                  count={one.count}
                  selected={one.id === pane}
                  autofocus={one.id === INSTALLED}
                  restoreKey={`addons-pane:${one.id}`}
                  onSelect={() => setPane(one.id)}
                />
              ))}
            </BpChipRow>
          </div>

          {pane === INSTALLED &&
            installed.map((addon, i) => {
              const enabled = isAddonEnabled(addon.transportUrl);
              return (
                <BpAddonRow
                  key={addon.transportUrl}
                  index={i + 1}
                  restoreKey={`addon:${addon.transportUrl}`}
                  id={idOf(addon)}
                  name={`${i + 1}. ${nameOf(addon)}`}
                  logo={resolveAddonLogo(addon.manifest?.logo, addon.transportUrl)}
                  note={enabled ? addonDescriptionText(addon.manifest) : t("Turned off")}
                  action={busy === addon.transportUrl ? t("Removing…") : t("Options")}
                  dim={!enabled}
                  busy={busy !== null}
                  onPress={() => setOpen(addon.transportUrl)}
                />
              );
            })}
          {studio &&
            pane === INSTALLED &&
            installed.length === 0 &&
            (manager.loading ? (
              <LoadingRows />
            ) : (
              <div data-bp-rail-row={1}>
                <BpsEmptyState
                  icon={<Puzzle size={30} strokeWidth={1.8} />}
                  title={t("No add-ons yet. Pick some from Top rated, or add one by its link.")}
                  action={
                    <BpsButton
                      tone="primary"
                      restoreKey="addons-empty:top"
                      onSelect={() => {
                        focusPane("top");
                        setPane("top");
                      }}
                    >
                      {t("Top rated")}
                    </BpsButton>
                  }
                />
              </div>
            ))}
          {!studio && pane === INSTALLED && installed.length === 0 && (
            <p className={NOTE}>
              {manager.loading
                ? t("Looking for your add-ons…")
                : t("No add-ons yet. Pick some from Top rated, or add one by its link.")}
            </p>
          )}

          {pane === LINK && (
            <>
              <div data-bp-rail-row={1}>
                <BpOnboardField
                  label={t("The add-on's link")}
                  value={link}
                  placeholder="https://…/manifest.json"
                  onChange={setLink}
                  onSubmit={() => void manager.install(LINK, link)}
                />
              </div>
              <div data-bp-rail-row={2}>
                {studio ? (
                  <BpsButton
                    tone="primary"
                    disabled={busy !== null || !link.trim()}
                    restoreKey="addons-link:add"
                    onSelect={() => void manager.install(LINK, link)}
                  >
                    {busy === LINK ? t("Adding…") : t("Add this add-on")}
                  </BpsButton>
                ) : (
                  <BpChipRow>
                    <BpChip
                      label={busy === LINK ? t("Adding…") : t("Add this add-on")}
                      disabled={busy !== null || !link.trim()}
                      restoreKey="addons-link:add"
                      onSelect={() => void manager.install(LINK, link)}
                    />
                  </BpChipRow>
                )}
              </div>
            </>
          )}

          {browsing &&
            directory.addons.map((addon, i) => {
              const has = installedIds.has(addon.manifest.id);
              return (
                <BpAddonRow
                  key={addon.uuid}
                  index={i + 1}
                  restoreKey={`addon-find:${addon.uuid}`}
                  id={addon.manifest.id}
                  name={addon.manifest.name}
                  logo={resolveAddonLogo(addon.manifest.logo, addon.manifestUrl)}
                  note={addonDescriptionText(addon.manifest)}
                  action={
                    has
                      ? t("Installed")
                      : busy === addon.uuid
                        ? t("Adding…")
                        : t("★ {n} · Add", { n: addon.stars })
                  }
                  busy={busy !== null || has}
                  onPress={() => void manager.install(addon.uuid, addon.manifestUrl)}
                />
              );
            })}
          {browsing && !quiet && (directory.more || directory.failed) && (
            <div data-bp-rail-row={directory.addons.length + 1}>
              <BpChipRow>
                <BpChip
                  label={
                    directory.loading
                      ? t("Loading…")
                      : directory.failed
                        ? t("Try again")
                        : t("Show more")
                  }
                  restoreKey="addons-more"
                  onSelect={directory.next}
                />
              </BpChipRow>
            </div>
          )}
          {quiet &&
            (directory.loading ? (
              <LoadingRows />
            ) : (
              <div data-bp-rail-row={1}>
                <BpsEmptyState
                  icon={<Puzzle size={30} strokeWidth={1.8} />}
                  title={
                    directory.failed
                      ? t(
                          "The add-on directory isn't answering. You can still add one by its link.",
                        )
                      : t("Nothing here right now.")
                  }
                  action={
                    directory.failed || directory.more ? (
                      <BpsButton
                        tone="primary"
                        restoreKey="addons-more"
                        onSelect={() => {
                          focusPane(pane);
                          directory.next();
                        }}
                      >
                        {directory.failed ? t("Try again") : t("Show more")}
                      </BpsButton>
                    ) : undefined
                  }
                />
              </div>
            ))}
          {browsing && !studio && directory.addons.length === 0 && (
            <p className={NOTE}>
              {directory.loading
                ? t("Loading add-ons…")
                : directory.failed
                  ? t("The add-on directory isn't answering. You can still add one by its link.")
                  : t("Nothing here right now.")}
            </p>
          )}
        </div>
      </div>

      {root &&
        createPortal(
          <>
            {chosen && (
              <BpAddonActions
                title={nameOf(chosen)}
                note={
                  isAddonEnabled(chosen.transportUrl)
                    ? t("Number {n} of {total}", { n: at + 1, total: installed.length })
                    : t("Turned off")
                }
                actions={actionsFor(chosen)}
                onClose={() => setOpen(null)}
              />
            )}
            {removing && (
              <BpConfirm
                title={t("Remove {name}?", { name: nameOf(removing) })}
                body={t(
                  "If you're signed in to Stremio, it also leaves your account and your other devices. You can add it again at any time.",
                )}
                cancelLabel={t("Keep it")}
                confirmLabel={t("Remove")}
                onCancel={() => setRemoving(null)}
                onConfirm={() => {
                  const addon = removing;
                  setRemoving(null);
                  void manager.remove(addon, nameOf(addon));
                }}
              />
            )}
            {manager.setup && <BpAddonSetup {...manager.setup} onClose={manager.closeSetup} />}
          </>,
          root,
        )}
    </div>
  );
}
