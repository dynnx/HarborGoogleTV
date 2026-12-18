import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getUiLanguage } from "@/lib/i18n";
import { pushBigPicture } from "@/lib/big-picture";
import { languageName } from "@/lib/manga/model";
import { SAVE_AHEAD, saveAheadLabel } from "@/lib/manga/reading-prefs";
import { isAndroidTv } from "@/lib/platform";
import { loadInstalledPlugins, installedPluginsSync } from "@/lib/manga/plugins";
import {
  addMangaSource,
  isOwnServerKind,
  removeMangaSource,
  saveOwnMangaSource,
  type MangaSource,
} from "@/lib/manga/sources";
import {
  ownServer,
  shownAddress,
  type OwnServer,
  type OwnServerKind,
} from "@/lib/own-servers/store";
import { RECOMMENDED_EXTENSIONS } from "@/lib/manga/seanime/recommended";
import type { SeanimeManifest } from "@/lib/manga/seanime/manifest";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { BpAddonActions } from "../addons/bp-addon-dialogs";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpRoomHead, BpSetRow, GROUP, HEADING } from "../extensions/bp-room";
import { BpServerForm } from "../extensions/bp-server-form";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { BpsButton, BpsButtonRow, useBpStudio } from "../studio";
import { setBpMangaPrefs, useBpMangaPrefs } from "./bp-manga-prefs";
import { useBpMangaSourceList } from "./use-bp-manga";

const installer = () => import("@/lib/manga/seanime/install");

const LANGUAGES = ["en", "es", "pt-br", "fr", "de", "it", "id", "vi", "tr", "ar", "ru", "ja", "ko"];
const OWN: { kind: OwnServerKind; name: string; note: string }[] = [
  { kind: "komga", name: "Komga", note: "Comics and manga from your own Komga server." },
  { kind: "kavita", name: "Kavita", note: "Comics and manga from your own Kavita server." },
  { kind: "opds", name: "OPDS feed", note: "Comics from any server with an OPDS address." },
];

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function OneButton({ label, disabled, restoreKey, onSelect }: Parameters<typeof BpChip>[0]) {
  const studio = useBpStudio();
  return studio ? (
    <BpsButtonRow>
      <BpsButton disabled={disabled} restoreKey={restoreKey} onSelect={onSelect}>
        {label}
      </BpsButton>
    </BpsButtonRow>
  ) : (
    <BpChipRow>
      <BpChip label={label} disabled={disabled} restoreKey={restoreKey} onSelect={onSelect} />
    </BpChipRow>
  );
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
  const [form, setForm] = useState<{ kind: OwnServerKind; edit?: OwnServer } | null>(null);
  const [acting, setActing] = useState<MangaSource | null>(null);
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
    if (source.kind === "suwayomi" || isOwnServerKind(source.kind))
      return t("Your own server · {address}", { address: shownAddress(source.baseUrl) });
    return source.baseUrl;
  };

  const page = (
    <div
      inert={!!form || undefined}
      className={`flex flex-col pt-[var(--bp-page-top)] ${
        form ? "invisible absolute inset-0" : "relative h-full"
      }`}
    >
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <BpRoomHead
            title={t("Manga sources")}
            note={t(
              "Harbor lists every title. A source is what its chapters come from. Extensions are made by other people and run on this TV, kept apart from the rest of Harbor.",
            )}
            status={busy ? t("Working on it…") : message}
          />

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
                    action={update ? t("Update") : ownServer(source.id) ? t("Manage") : t("Remove")}
                    busy={busy !== null}
                    onPress={() => {
                      if (update) void run(source.id, () => install(update));
                      else if (ownServer(source.id)) setActing(source);
                      else setRemoving(source);
                    }}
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
              <OneButton
                label={busy === "link" ? t("Looking…") : t("Add extension")}
                disabled={busy !== null || !link.trim()}
                restoreKey="manga-link:add"
                onSelect={() => void addLink()}
              />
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
            <BpActionRow
              index={row()}
              restoreKey="manga-extensions"
              name={t("More kinds of extensions")}
              note={t("Add lists made for Aidoku, Mangayomi and others.")}
              action={t("Open")}
              onPress={() => pushBigPicture({ kind: "more-extensions" })}
            />
          </>

          <>
            <h2 className={HEADING}>{t("Your own servers")}</h2>
            {OWN.map((own) => (
              <BpActionRow
                index={row()}
                key={own.kind}
                restoreKey={`manga-own:${own.kind}`}
                name={t(own.name)}
                note={t(own.note)}
                action={t("Connect")}
                onPress={() => setForm({ kind: own.kind })}
              />
            ))}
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
              <OneButton
                label={t("Add server")}
                disabled={busy !== null || !server.trim()}
                restoreKey="manga-server:add"
                onSelect={() => void addServer()}
              />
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
            <BpSetRow
              index={row()}
              restoreKey="manga-data-saver"
              name={t("Data saver")}
              note={t("Smaller pages from MangaDex. They load faster and look a little softer.")}
              on={prefs.dataSaver}
              onPress={() => setBpMangaPrefs({ dataSaver: !prefs.dataSaver })}
            />
            {!isAndroidTv() && (
              <>
                <BpSetRow
                  index={row()}
                  restoreKey="manga-save-ahead"
                  name={t("Save ahead")}
                  note={t(
                    "Downloads the next chapters of what you are reading each time you finish one.",
                  )}
                  value={saveAheadLabel(prefs.saveAhead, t)}
                  onPress={() =>
                    setBpMangaPrefs({
                      saveAhead:
                        SAVE_AHEAD[(SAVE_AHEAD.indexOf(prefs.saveAhead) + 1) % SAVE_AHEAD.length],
                    })
                  }
                />
                <BpSetRow
                  index={row()}
                  restoreKey="manga-delete-read"
                  name={t("Delete once read")}
                  note={t("Removes a downloaded chapter after you finish it and close the reader.")}
                  on={prefs.deleteRead}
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

  return (
    <>
      {page}
      {form && (
        <BpServerForm
          kind={form.kind}
          edit={form.edit}
          returnKey={form.edit ? `manga-source:${form.edit.id}` : `manga-own:${form.kind}`}
          onSaved={(saved) => {
            if (!saveOwnMangaSource(saved)) return false;
            enableSearch();
            setMessage(t("{name} is ready.", { name: saved.name }));
            return true;
          }}
          onBack={() => setForm(null)}
        />
      )}
      {acting &&
        root &&
        createPortal(
          <BpAddonActions
            title={acting.name}
            note={shownAddress(acting.baseUrl)}
            actions={[
              {
                key: "edit",
                label: t("Edit"),
                run: () => {
                  const edit = ownServer(acting.id);
                  if (edit) setForm({ kind: edit.kind, edit });
                },
              },
              { key: "remove", label: t("Remove"), run: () => setRemoving(acting) },
            ]}
            onClose={() => setActing(null)}
          />,
          root,
        )}
    </>
  );
}
