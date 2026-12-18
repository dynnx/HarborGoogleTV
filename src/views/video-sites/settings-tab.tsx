import { useEffect, useState, type ReactNode } from "react";
import { Globe, Link2, Loader2 } from "@/views/settings/icons";
import { Dropdown } from "@/components/dropdown";
import { confirmDialog } from "@/lib/dialog";
import { useT } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import type { GrayjayEntry } from "@/lib/addon-formats/grayjay/config";
import { readLink, siteFromOffer, type SiteOffer } from "@/lib/video-sites/install";
import { nativeSiteFetch } from "@/lib/video-sites/native-fetch";
import { checkSiteVersions, useVideoSites } from "@/lib/video-sites/sites";
import { loadSites, removeSite, saveSite, type InstalledSite } from "@/lib/video-sites/store";
import { useView } from "@/lib/view";
import {
  ModalButton,
  ROW_ACTION,
  ROW_ACTION_DANGER,
  ROW_ACTION_PRIMARY,
  SettingGroup,
  SettingRow,
  SettingsModal,
} from "@/views/settings/kit";
import { Section, ToggleRow } from "@/views/settings/shared";
import { installErrorText } from "./copy";
import { SiteIcon } from "./video-sites-view";

export function VideoSitesTab() {
  const t = useT();
  const { settings } = useSettings();
  const { setView } = useView();
  const sites = useVideoSites();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [list, setList] = useState<{ address: string; entries: GrayjayEntry[] } | null>(null);
  const [offer, setOffer] = useState<SiteOffer | null>(null);
  const [changing, setChanging] = useState<string | null>(null);

  useEffect(() => {
    if (settings.pluginsAutoCheck) void checkSiteVersions();
  }, [settings.pluginsAutoCheck]);

  const accept = async (accepted: SiteOffer) => {
    const site = siteFromOffer(accepted, Date.now());
    await saveSite(site);
    setNote(
      accepted.replaces
        ? t("{name} is up to date.", { name: site.config.name })
        : t("Added {name}. It is under Video sites in the menu.", { name: site.config.name }),
    );
  };

  const read = async (address: string, updating: InstalledSite | null = null) => {
    if (!address.trim() || busy) return;
    setBusy(updating?.id ?? address);
    setError(null);
    setNote(null);
    try {
      const got = await readLink(address, await loadSites(), nativeSiteFetch);
      if (got.kind === "list") setList(got);
      else {
        const { offer: found } = got;
        const same = found.replaces && found.config.version <= found.replaces.config.version;
        if (updating && same) {
          await saveSite({ ...updating, checkedAt: Date.now(), newVersion: null });
          setNote(t("{name} is up to date.", { name: updating.config.name }));
        }
        // An update that asks for nothing new was already agreed to.
        else if (updating && !found.newAddresses.length && found.signature === updating.signature)
          await accept(found);
        else setOffer(found);
      }
      if (!updating && got.kind === "list") setLink("");
    } catch (problem) {
      setError(installErrorText(t, problem));
    }
    setBusy("");
  };

  const remove = async (site: InstalledSite) => {
    if (!(await confirmDialog(t("Remove {name} from Harbor?", { name: site.config.name })))) return;
    await removeSite(site.id);
    setNote(null);
  };

  const inList = list?.entries.filter((e) => !sites.some((s) => s.configUrl === e.configUrl));
  const edited = sites.find((s) => s.id === changing);

  return (
    <>
      <Section
        title={t("Add a video site")}
        subtitle={t(
          "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.",
        )}
      >
        <SettingRow
          wide
          icon={<Link2 size={18} strokeWidth={2} />}
          label={t("Plugin link")}
          desc={
            note ??
            t(
              "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.",
            )
          }
          warn={error ?? undefined}
        >
          <div className="flex w-full min-w-0 gap-2.5">
            <div className="hset-field min-w-0 flex-1" dir="ltr">
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void read(link);
                  }
                }}
                aria-label={t("Plugin link")}
                placeholder="https://example.com/config.json"
                inputMode="url"
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-[15px]"
              />
            </div>
            <button
              type="button"
              className={ROW_ACTION_PRIMARY}
              disabled={!!busy || !link.trim()}
              onClick={() => void read(link)}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : t("Look")}
            </button>
          </div>
        </SettingRow>
      </Section>

      {list && inList && (
        <Section title={t("In that list")} subtitle={list.address}>
          {inList.length === 0 && <SettingRow label={t("You already have everything in it.")} />}
          {inList.map((entry) => (
            <SettingRow
              key={entry.configUrl}
              icon={<Globe size={18} strokeWidth={2} />}
              label={entry.name}
              desc={entry.description || entry.configUrl}
            >
              <button
                type="button"
                className={ROW_ACTION}
                disabled={!!busy}
                onClick={() => void read(entry.configUrl)}
              >
                {busy === entry.configUrl ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  t("Look")
                )}
              </button>
            </SettingRow>
          ))}
        </Section>
      )}

      <Section title={t("Your video sites")}>
        {sites.length === 0 ? (
          <SettingRow
            icon={<Globe size={18} strokeWidth={2} />}
            label={t("No video sites yet")}
            desc={t("Once you add one, Video sites appears in the menu.")}
          />
        ) : (
          sites.map((site) => (
            <SettingRow
              key={site.id}
              icon={<SiteIcon site={site} size={22} />}
              label={site.config.name}
              desc={[
                site.config.author && t("by {name}", { name: site.config.author }),
                t("version {n}", { n: site.config.version }),
                site.newVersion !== null && t("version {n} is ready", { n: site.newVersion }),
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <div className="flex justify-end gap-2 whitespace-nowrap">
                {site.config.settings.some((s) => s.kind !== "heading") && (
                  <button type="button" className={ROW_ACTION} onClick={() => setChanging(site.id)}>
                    {t("Settings")}
                  </button>
                )}
                <button
                  type="button"
                  className={site.newVersion === null ? ROW_ACTION : ROW_ACTION_PRIMARY}
                  disabled={!!busy}
                  onClick={() => void read(site.configUrl, site)}
                >
                  {busy === site.id ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : site.newVersion === null ? (
                    t("Check for update")
                  ) : (
                    t("Update")
                  )}
                </button>
                <button
                  type="button"
                  className={ROW_ACTION_DANGER}
                  onClick={() => void remove(site)}
                >
                  {t("Remove")}
                </button>
              </div>
            </SettingRow>
          ))
        )}
        {sites.length > 0 && (
          <SettingRow label={t("Watch")} desc={t("Browse, search and play from the sites you added.")}>
            <button type="button" className={ROW_ACTION} onClick={() => setView("video-sites")}>
              {t("Open Video sites")}
            </button>
          </SettingRow>
        )}
      </Section>

      {offer && (
        <OfferModal
          offer={offer}
          onClose={() => setOffer(null)}
          onAccept={() => {
            setOffer(null);
            setLink("");
            accept(offer).catch((problem) => setError(installErrorText(t, problem)));
          }}
        />
      )}
      {edited && (
        <SiteSettingsModal key={edited.id} site={edited} onClose={() => setChanging(null)} />
      )}
    </>
  );
}

function hostText(t: ReturnType<typeof useT>, rule: string): string {
  if (rule.toLowerCase() === "everywhere") return t("Any address on the internet");
  if (rule.startsWith(".")) return t("{host} and everything under it", { host: rule.slice(1) });
  return rule;
}

function OfferModal({
  offer,
  onClose,
  onAccept,
}: {
  offer: SiteOffer;
  onClose: () => void;
  onAccept: () => void;
}) {
  const t = useT();
  const { config, replaces, newAddresses } = offer;
  const addresses = replaces ? newAddresses : config.allowUrls;
  const facts = [
    offer.signature === "valid"
      ? t("The plugin is signed, and the signature fits.")
      : t("The plugin is not signed, so Harbor can't tell if someone changed it."),
    offer.runsFetchedCode
      ? t("It can run code it gets from those addresses. That code stays locked in with the plugin.")
      : "",
    t("It can't see your files, your accounts or the rest of Harbor."),
    config.usesSignIn
      ? t("Harbor can't sign in to video sites, so parts that need an account won't work.")
      : "",
    config.usesCaptcha
      ? t("The site may ask to check that you are a person. Harbor can't do that check, so it stops there.")
      : "",
  ].filter(Boolean);
  return (
    <SettingsModal
      open
      onClose={onClose}
      width={600}
      title={
        replaces
          ? t("Update {name}?", { name: config.name })
          : t("Add {name}?", { name: config.name })
      }
      sub={t(
        "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.",
      )}
      actions={
        <>
          <ModalButton ghost onClick={onClose}>
            {t("Cancel")}
          </ModalButton>
          <ModalButton onClick={onAccept}>{replaces ? t("Update") : t("Add")}</ModalButton>
        </>
      }
    >
      <dl className="flex flex-col gap-4 text-[15px] leading-[22px]">
        <Fact name={t("Made by")}>{config.author || t("It does not say")}</Fact>
        <Fact name={t("Comes from")}>
          <span className="break-all font-mono text-[13px]">{offer.configUrl}</span>
        </Fact>
        {config.description && <Fact name={t("What it says")}>{config.description}</Fact>}
      </dl>
      <SettingGroup
        label={replaces ? t("New addresses it may contact") : t("Addresses it may contact")}
      >
        <ul className="max-h-[180px] overflow-y-auto text-[14px] leading-[22px] text-ink-muted">
          {addresses.length ? (
            addresses.map((rule) => <li key={rule}>{hostText(t, rule)}</li>)
          ) : (
            <li>{t("None")}</li>
          )}
        </ul>
      </SettingGroup>
      <SettingGroup label={t("Good to know")}>
        <ul className="flex list-disc flex-col gap-1.5 ps-5 text-[14px] leading-[20px] text-ink-muted">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </SettingGroup>
    </SettingsModal>
  );
}

function SiteSettingsModal({ site, onClose }: { site: InstalledSite; onClose: () => void }) {
  const t = useT();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      site.config.settings
        .filter((s) => s.kind !== "heading")
        .map((s) => [s.key, site.settings[s.key] ?? s.fallback]),
    ),
  );
  const set = (key: string, value: string) => setValues((now) => ({ ...now, [key]: value }));
  const groups: { label?: string; items: InstalledSite["config"]["settings"] }[] = [{ items: [] }];
  for (const s of site.config.settings) {
    if (s.kind === "heading") groups.push({ label: s.name, items: [] });
    else if (!s.needs || values[s.needs] === "true") groups.at(-1)!.items.push(s);
  }
  return (
    <SettingsModal
      open
      onClose={onClose}
      width={560}
      title={site.config.name}
      sub={t("Settings this plugin asked for. Stored on this computer only.")}
      actions={
        <>
          <ModalButton ghost onClick={onClose}>
            {t("Cancel")}
          </ModalButton>
          <ModalButton
            onClick={() => void saveSite({ ...site, settings: values }).then(onClose)}
          >
            {t("Save")}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-6 [&_.hset-row]:gap-5! [&_.hset-row]:py-2!">
        {groups
          .filter((g) => g.items.length)
          .map((group, i) => (
            <SettingGroup key={i} label={group.label}>
              {group.items.map((s) =>
                s.kind === "toggle" ? (
                  <ToggleRow
                    key={s.key}
                    label={s.name}
                    sub={s.description}
                    value={values[s.key] === "true"}
                    onChange={(on) => {
                      if (on && s.warning)
                        void confirmDialog(s.warning).then((yes) => yes && set(s.key, "true"));
                      else set(s.key, String(on));
                    }}
                  />
                ) : s.kind === "choice" ? (
                  <SettingRow key={s.key} label={s.name} desc={s.description}>
                    <Dropdown
                      ariaLabel={s.name}
                      value={values[s.key]}
                      options={s.options.map((label, at) => ({ value: String(at), label }))}
                      onChange={(value) => set(s.key, value)}
                    />
                  </SettingRow>
                ) : (
                  <SettingRow key={s.key} wide label={s.name} desc={s.description}>
                    <div className="hset-field">
                      <input
                        aria-label={s.name}
                        value={values[s.key]}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(e) => set(s.key, e.target.value)}
                      />
                    </div>
                  </SettingRow>
                ),
              )}
            </SettingGroup>
          ))}
      </div>
    </SettingsModal>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-semibold text-ink">{name}</dt>
      <dd className="text-ink-muted">{children}</dd>
    </div>
  );
}
