import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getUiLanguage } from "@/lib/i18n";
import { languageName } from "@/lib/manga/model";
import { SAVE_AHEAD, saveAheadLabel } from "@/lib/manga/reading-prefs";
import { isAndroidTv } from "@/lib/platform";
import { loadInstalledPlugins, installedPluginsSync } from "@/lib/manga/plugins";
import { addMangaSource, removeMangaSource, type MangaSource } from "@/lib/manga/sources";
import { RECOMMENDED_EXTENSIONS } from "@/lib/manga/seanime/recommended";
import type { SeanimeManifest } from "@/lib/manga/seanime/manifest";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { BODY, TITLE } from "../bp-connect-parts";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { setBpMangaPrefs, useBpMangaPrefs } from "./bp-manga-prefs";
import { useBpMangaSourceList } from "./use-bp-manga";

const installer = () => import("@/lib/manga/seanime/install");

// A new group of rows. They stay siblings, so Up and Down can count them.
const GROUP = "mt-[clamp(10px,1.8vh,24px)]";
const HEADING =
  "mt-[clamp(10px,1.8vh,24px)] text-[clamp(11px,1.5vh,17px)] font-bold uppercase tracking-[0.18em] text-ink-subtle";
const LANGUAGES = ["en", "es", "pt-br", "fr", "de", "it", "id", "vi", "tr", "ar", "ru", "ja", "ko"];

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function BpMangaSources() {
  const t = useBpT();
  const { activeProfile } = useProfiles();
  const { sources } = useBpMangaSourceList();
  const prefs = useBpMangaPrefs();
  const { settings, update } = useSettings();
  const [link, setLink] = useState("");
  const [server, setServer] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [found, setFound] = useState<SeanimeManifest[]>([]);
  const [updates, setUpdates] = useState<Map<string, SeanimeManifest>>(new Map());
  const [removing, setRemoving] = useState<MangaSource | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    void loadInstalledPlugins()
      .then(async () => (await installer()).findSeanimeUpdates())
      .then((next) => {
        if (alive.current) setUpdates(next);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
    };
  }, []);

  const run = async (key: string, work: () => Promise<string>) => {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    let note: string;
    try {
      note = await work();
    } catch (error) {
      note = t(reason(error));
    }
    if (!alive.current) return;
    setMessage(note);
    setBusy(null);
  };

  // Harbor's own search asks manga sources only once this is on.
  const enableSearch = () => {
    if (!settings.mangaEnabled) update({ mangaEnabled: true });
  };

  const install = async (manifest: SeanimeManifest): Promise<string> => {
    const plugin = await (await installer()).installSeanime(manifest);
    enableSearch();
    setUpdates((held) => {
      const next = new Map(held);
      next.delete(plugin.id);
      return next;
    });
    return t("{name} is ready.", { name: plugin.name });
  };

  const addRecommended = (url: string, name: string) =>
    run(url, async () => {
      const [manifest] = await (await installer()).lookUpSeanime(url);
      if (!manifest) return t("{name} isn't available right now.", { name });
      return install(manifest);
    });

  const addLink = () =>
    run("link", async () => {
      const address = link.trim();
      if (!/^https?:\/\//i.test(address)) return t("Type the whole link, starting with https://");
      const list = await (await installer()).lookUpSeanime(address);
      if (list.length === 1) {
        const note = await install(list[0]);
        setLink("");
        return note;
      }
      setFound(list);
      return t("{n} extensions at that link. Pick the ones you want.", { n: list.length });
    });

  const addServer = () =>
    run("server", async () => {
      const address = server.trim();
      const full = /^https?:\/\//i.test(address) ? address : `http://${address}`;
      const added = address ? addMangaSource("", full, "suwayomi") : null;
      if (!added) return t("That isn't a server address.");
      setServer("");
      enableSearch();
      return t("{name} is ready.", { name: added.name });
    });

  // Nothing rates what the sources carry.
  if (activeProfile?.kid) return null;

  const held = new Set(sources.map((s) => s.id));
  const offered = RECOMMENDED_EXTENSIONS.filter((e) => !held.has(e.id));
  const plugins = new Map(installedPluginsSync().map((p) => [p.id, p]));
  const root = document.querySelector("[data-bp-root]");
  let rows = 0;
  const row = () => rows++;

  const describe = (source: MangaSource): string => {
    if (updates.has(source.id))
      return t("Version {version} is out.", { version: updates.get(source.id)!.version });
    const plugin = plugins.get(source.id);
    if (plugin) return t("Extension · version {version}", { version: plugin.version });
    if (source.kind === "suwayomi")
      return t("Your own server · {address}", { address: source.baseUrl });
    return source.baseUrl;
  };

  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <div className="flex flex-col gap-[6px]">
            <h1 className={TITLE}>{t("Manga sources")}</h1>
            <p className={`${BODY} max-w-[72ch] text-ink-subtle`}>
              {t(
                "Harbor lists every title. A source is what its chapters come from. Extensions are made by other people and run on this TV, kept apart from the rest of Harbor.",
              )}
            </p>
            <p
              role="status"
              className="min-h-[1.5em] text-[clamp(13px,1.8vh,21px)] font-semibold text-ink"
            >
              {busy ? t("Working on it…") : message}
            </p>
          </div>

          {offered.length > 0 && (
            <>
              <h2 className={HEADING}>{t("Recommended")}</h2>
              {offered.map((e) => (
                <BpActionRow
                  index={row()}
                  key={e.id}
                  restoreKey={`manga-add:${e.id}`}
                  name={e.name}
                  note={t(e.pitch)}
                  action={busy === e.url ? t("Adding…") : t("Add")}
                  busy={busy !== null}
                  onPress={() => void addRecommended(e.url, e.name)}
                />
              ))}
            </>
          )}

          {sources.length > 0 && (
            <>
              <h2 className={HEADING}>{t("Your sources")}</h2>
              {sources.map((source) => {
                const update = updates.get(source.id);
                return (
                  <BpActionRow
                    index={row()}
                    key={source.id}
                    restoreKey={`manga-source:${source.id}`}
                    name={source.name}
                    note={describe(source)}
                    action={update ? t("Update") : t("Remove")}
                    busy={busy !== null}
                    onPress={() =>
                      update ? void run(source.id, () => install(update)) : setRemoving(source)
                    }
                  />
                );
              })}
            </>
          )}

          <>
            <div data-bp-rail-row={row()} className={GROUP}>
              <BpOnboardField
                label={t("Add an extension by link")}
                value={link}
                placeholder="https://…/manifest.json"
                onChange={setLink}
                onSubmit={() => void addLink()}
              />
            </div>
            <div data-bp-rail-row={row()}>
              <BpChipRow>
                <BpChip
                  label={busy === "link" ? t("Looking…") : t("Add extension")}
                  disabled={busy !== null || !link.trim()}
                  restoreKey="manga-link:add"
                  onSelect={() => void addLink()}
                />
              </BpChipRow>
            </div>
            {found.map((manifest) => (
              <BpActionRow
                index={row()}
                key={manifest.id}
                restoreKey={`manga-found:${manifest.id}`}
                name={manifest.name}
                note={manifest.description ?? t("Version {version}", { version: manifest.version })}
                action={
                  held.has(`sx-${manifest.id.toLowerCase()}`)
                    ? t("Added")
                    : busy === manifest.id
                      ? t("Adding…")
                      : t("Add")
                }
                busy={busy !== null || held.has(`sx-${manifest.id.toLowerCase()}`)}
                onPress={() => void run(manifest.id, () => install(manifest))}
              />
            ))}
          </>

          <>
            <div data-bp-rail-row={row()} className={GROUP}>
              <BpOnboardField
                label={t("Your own Suwayomi server")}
                value={server}
                placeholder="192.168.1.10:4567"
                onChange={setServer}
                onSubmit={() => void addServer()}
              />
            </div>
            <div data-bp-rail-row={row()}>
              <BpChipRow>
                <BpChip
                  label={t("Add server")}
                  disabled={busy !== null || !server.trim()}
                  restoreKey="manga-server:add"
                  onSelect={() => void addServer()}
                />
              </BpChipRow>
            </div>
          </>

          <>
            <h2 className={HEADING}>{t("Read in")}</h2>
            <div data-bp-rail-row={row()}>
              <BpChipRow>
                <BpChip
                  label={t("Same as Harbor ({language})", {
                    language: languageName(getUiLanguage().split("-")[0].toLowerCase()),
                  })}
                  selected={!prefs.language}
                  restoreKey="manga-lang:auto"
                  onSelect={() => setBpMangaPrefs({ language: "" })}
                />
                {LANGUAGES.map((code) => (
                  <BpChip
                    key={code}
                    label={languageName(code)}
                    selected={prefs.language === code}
                    restoreKey={`manga-lang:${code}`}
                    onSelect={() => setBpMangaPrefs({ language: code })}
                  />
                ))}
              </BpChipRow>
            </div>
            <h2 className={HEADING}>{t("Reading")}</h2>
            <BpActionRow
              index={row()}
              restoreKey="manga-data-saver"
              name={t("Data saver")}
              note={t("Smaller pages from MangaDex. They load faster and look a little softer.")}
              action={prefs.dataSaver ? t("On") : t("Off")}
              onPress={() => setBpMangaPrefs({ dataSaver: !prefs.dataSaver })}
            />
            {!isAndroidTv() && (
              <>
                <BpActionRow
                  index={row()}
                  restoreKey="manga-save-ahead"
                  name={t("Save ahead")}
                  note={t(
                    "Downloads the next chapters of what you are reading each time you finish one.",
                  )}
                  action={saveAheadLabel(prefs.saveAhead, t)}
                  onPress={() =>
                    setBpMangaPrefs({
                      saveAhead:
                        SAVE_AHEAD[(SAVE_AHEAD.indexOf(prefs.saveAhead) + 1) % SAVE_AHEAD.length],
                    })
                  }
                />
                <BpActionRow
                  index={row()}
                  restoreKey="manga-delete-read"
                  name={t("Delete once read")}
                  note={t("Removes a downloaded chapter after you finish it and close the reader.")}
                  action={prefs.deleteRead ? t("On") : t("Off")}
                  onPress={() => setBpMangaPrefs({ deleteRead: !prefs.deleteRead })}
                />
              </>
            )}
          </>
        </div>
      </div>
      {removing &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Remove {name}?", { name: removing.name })}
            body={t("Your reading places are kept. You can add it again at any time.")}
            cancelLabel={t("Keep it")}
            confirmLabel={t("Remove")}
            onCancel={() => setRemoving(null)}
            onConfirm={() => {
              const source = removing;
              setRemoving(null);
              void run(source.id, async () => {
                await removeMangaSource(source.id);
                return t("{name} was removed.", { name: source.name });
              });
            }}
          />,
          root,
        )}
    </div>
  );
}
