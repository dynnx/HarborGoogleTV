import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { List, Puzzle } from "lucide-react";
import {
  detectRepoKind,
  kindFor,
  pluginKinds,
  usePluginKindsVersion,
  type PluginKind,
  type PluginView,
  type RepoView,
} from "@/lib/plugins";
import { addressesToTrust } from "@/lib/plugins/trust";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { PluginError, splitRepoLinks } from "@/lib/streams/plugins";
import {
  entryKindLabel,
  errorText,
  formatLabel,
  kindLabel,
  skippedText,
  stateCopy,
} from "@/views/settings/plugins-panel/copy";
import { BpAddonActions, type BpAddonAction } from "../addons/bp-addon-dialogs";
import { BpAddonRow } from "../addons/bp-addon-row";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpBookSources } from "../books/bp-book-sources";
import { useHasBooks } from "../books/bp-books-state";
import {
  BpsButton,
  BpsButtonRow,
  BpsEmptyState,
  BpsUnderlineTabs,
  type BpsTab,
  useBpStudio,
} from "../studio";
import { BpExtensionList } from "./bp-extension-list";
import {
  BpField,
  BpPhoneChip,
  BpRoom,
  BpRowsLoading,
  bpRootElement,
  BpSetRow,
  focusBpKey,
  NOTE,
  useBpWork,
} from "./bp-room";
import { BpSettingsForm, type BpFormField } from "./bp-settings-form";

type Pane = "installed" | "add" | "lists";

const pluginKey = (plugin: { kind: PluginKind; id: string }) => `ext:${plugin.kind}:${plugin.id}`;

async function addList(link: string): Promise<RepoView> {
  const { kind, url } = await detectRepoKind(link);
  const adapter = kindFor(kind);
  const repo = await adapter.addRepo(url);
  if (repo.format !== "android-extension" && !repo.foreign) return repo;
  await adapter.removeRepo(repo.url);
  throw new PluginError("desktop-only");
}

export function BpExtensions() {
  const t = useBpT();
  const books = useHasBooks();
  const studio = useBpStudio();
  const { activeProfile } = useProfiles();
  const { settings, update } = useSettings();
  const version = usePluginKindsVersion();
  const work = useBpWork((error) => errorText(t, error));
  const { busy, run } = work;
  const [ready, setReady] = useState(false);
  const [pane, setPane] = useState<Pane | null>(null);
  const [link, setLink] = useState("");
  const [trusting, setTrusting] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PluginView | null>(null);
  const [servers, setServers] = useState(false);
  const [setting, setSetting] = useState<PluginView | null>(null);

  useEffect(() => {
    let gone = false;
    void Promise.allSettled(pluginKinds().map((adapter) => adapter.load())).then(() => {
      if (!gone) setReady(true);
    });
    return () => {
      gone = true;
    };
  }, []);

  const { plugins, repos } = useMemo(() => {
    void version;
    void ready;
    return {
      plugins: pluginKinds()
        .flatMap((adapter) => adapter.plugins())
        .sort((a, b) => a.name.localeCompare(b.name)),
      repos: pluginKinds().flatMap((adapter) => adapter.repos()),
    };
  }, [version, ready]);

  if (activeProfile?.kid) return null;

  const at: Pane = pane ?? (plugins.length || !ready ? "installed" : "add");
  const listed = repos.find((repo) => `${repo.kind}|${repo.url}` === open);
  const actingOn = plugins.find((plugin) => pluginKey(plugin) === acting);
  const root = bpRootElement();

  // Harbor's own manga search asks extensions only once this is on.
  const installed = (kind: PluginKind) => {
    if (kind === "manga" && !settings.mangaEnabled) update({ mangaEnabled: true });
  };

  const askToAdd = () => {
    const links = splitRepoLinks(link);
    if (!links.length || busy) return;
    const addresses = addressesToTrust(links);
    if (addresses.length) setTrusting(addresses);
    else work.setMessage(t("Type the whole link, starting with https://"));
  };

  const add = (links: string[]) =>
    run("add", async () => {
      let last: RepoView | null = null;
      let failure: unknown = null;
      for (const one of links)
        try {
          last = await addList(one);
        } catch (error) {
          failure = error;
        }
      if (!last) throw failure;
      setLink("");
      setOpen(`${last.kind}|${last.url}`);
      return [
        t("Added {repo} with {count} providers.", {
          repo: last.name,
          count: last.entries.length,
        }),
        last.skipped ? skippedText(t, last.skipped) : "",
        failure ? errorText(t, failure) : "",
      ]
        .filter(Boolean)
        .join(" ");
    });

  const describe = (plugin: PluginView): string => {
    const state = stateCopy(t, plugin);
    return (
      state.lock ??
      state.warn ??
      state.desc ??
      [
        entryKindLabel(t, plugin.format) ?? kindLabel(t, plugin.kind),
        formatLabel(t, plugin.format),
        t("Version {version}", { version: plugin.version }),
        plugin.repoName,
      ]
        .filter(Boolean)
        .join(" · ")
    );
  };

  const actionsFor = (plugin: PluginView): BpAddonAction[] => {
    const adapter = kindFor(plugin.kind);
    const actions: BpAddonAction[] = [];
    if (plugin.updateVersion && adapter.update)
      actions.push({
        key: "update",
        label: t("Update to v{version}", { version: plugin.updateVersion }),
        run: () =>
          void run(plugin.id, async () => {
            await adapter.update!(plugin.id);
            return t("{name} is up to date.", { name: plugin.name });
          }),
      });
    actions.push({
      key: "power",
      label: plugin.enabled ? t("Turn off") : t("Turn on"),
      run: () =>
        void run(plugin.id, async () => {
          await adapter.setEnabled(plugin.id, !plugin.enabled);
          return null;
        }),
    });
    if (plugin.checkable && adapter.check)
      actions.push({
        key: "check",
        label: t("Check it works"),
        run: () =>
          void run(plugin.id, async () => {
            const wait = Math.min(120, Math.max(8, settings.addonTimeoutSec || 30)) * 1000;
            const got = await adapter.check!(plugin.id, wait);
            if (got.error) return t("Failed: {error}", { error: got.error });
            return got.count > 0
              ? t("Found {count} streams in {seconds}s.", {
                  count: got.count,
                  seconds: (got.ms / 1000).toFixed(1),
                })
              : t("No streams came back.");
          }),
      });
    if (plugin.hasSettings && adapter.settingsFields)
      actions.push({ key: "settings", label: t("Settings"), run: () => setSetting(plugin) });
    if (plugin.canRevert && plugin.previousVersion && adapter.revert)
      actions.push({
        key: "revert",
        label: t("Revert to v{version}", { version: plugin.previousVersion }),
        run: () =>
          void run(plugin.id, async () => {
            await adapter.revert!(plugin.id);
            return null;
          }),
      });
    actions.push({ key: "remove", label: t("Remove"), run: () => setRemoving(plugin) });
    return actions;
  };

  const panes: BpsTab<Pane>[] = [
    { id: "installed", label: t("Installed"), count: plugins.length },
    { id: "add", label: t("Add by link") },
    { id: "lists", label: t("Lists"), count: repos.length },
  ];
  const goAdd = () => {
    setPane("add");
    focusBpKey("ext-pane:add");
  };

  let rows = 0;
  return (
    <>
      <BpRoom
        title={t("Extensions")}
        note={t(
          "Extensions find films, shows, manga and books on websites Pier does not know. Pier comes with none. They are made by other people and run here apart from the rest of Pier.",
        )}
        status={work.status}
        hidden={!!listed || !!setting || servers}
      >
        <div data-bp-rail-row={rows++} className={studio ? "mb-[clamp(6px,1vh,14px)]" : undefined}>
          {studio ? (
            <BpsUnderlineTabs
              tabs={panes}
              value={at}
              onChange={setPane}
              label={t("Extensions")}
              restoreKey="ext-pane"
            />
          ) : (
            <BpChipRow>
              <BpChip
                label={t("Installed")}
                count={plugins.length}
                selected={at === "installed"}
                autofocus
                restoreKey="ext-pane:installed"
                onSelect={() => setPane("installed")}
              />
              <BpChip
                label={t("Add by link")}
                selected={at === "add"}
                restoreKey="ext-pane:add"
                onSelect={() => setPane("add")}
              />
              <BpChip
                label={t("Lists")}
                count={repos.length}
                selected={at === "lists"}
                restoreKey="ext-pane:lists"
                onSelect={() => setPane("lists")}
              />
            </BpChipRow>
          )}
        </div>

        {at === "installed" && (
          <>
            {plugins.some((plugin) => plugin.kind === "stream") && (
              <BpSetRow
                index={rows++}
                restoreKey="ext:use"
                name={t("Ask extensions for streams")}
                note={t("Off pauses them all without removing anything.")}
                on={settings.pluginsEnabled}
                onPress={() => update({ pluginsEnabled: !settings.pluginsEnabled })}
              />
            )}
            {!plugins.length &&
              (!studio ? (
                <p className={NOTE}>
                  {ready
                    ? t(
                        "Nothing installed yet. Add a list by link, then pick what you want from it.",
                      )
                    : t("Loading…")}
                </p>
              ) : ready ? (
                <div data-bp-rail-row={rows++}>
                  <BpsEmptyState
                    icon={<Puzzle size={28} strokeWidth={1.8} />}
                    title={t("Nothing installed yet")}
                    description={t("Add a list by link, then pick what you want from it.")}
                    action={
                      <BpsButton tone="primary" restoreKey="ext-empty:add" onSelect={goAdd}>
                        {t("Add by link")}
                      </BpsButton>
                    }
                  />
                </div>
              ) : (
                <BpRowsLoading />
              ))}
            {plugins.map((plugin) => (
              <BpAddonRow
                index={rows++}
                key={pluginKey(plugin)}
                restoreKey={pluginKey(plugin)}
                id={plugin.id}
                name={plugin.name}
                logo={plugin.icon ?? null}
                note={describe(plugin)}
                action={
                  busy === plugin.id ? t("Working…") : plugin.enabled ? t("Manage") : t("Off")
                }
                dim={!plugin.enabled}
                onPress={() => setActing(pluginKey(plugin))}
              />
            ))}
          </>
        )}

        {at === "add" && (
          <>
            <BpField
              index={rows++}
              label={t("Repository link")}
              value={link}
              placeholder="https://github.com/user/repo"
              onChange={setLink}
              onSubmit={askToAdd}
            />
            <div data-bp-rail-row={rows++}>
              {studio ? (
                <BpsButtonRow wrap>
                  <BpsButton
                    tone="primary"
                    disabled={!link.trim()}
                    restoreKey="ext-add"
                    onSelect={askToAdd}
                  >
                    {busy === "add" ? t("Checking…") : t("Add")}
                  </BpsButton>
                  <BpPhoneChip button />
                </BpsButtonRow>
              ) : (
                <BpChipRow>
                  <BpChip
                    label={busy === "add" ? t("Checking…") : t("Add")}
                    disabled={!link.trim()}
                    restoreKey="ext-add"
                    onSelect={askToAdd}
                  />
                  <BpPhoneChip />
                </BpChipRow>
              )}
            </div>
            <p className={NOTE}>
              {t("Pick a box, press OK, then type with the remote or your phone.")}
            </p>
            <p className={studio ? `${NOTE} mb-[clamp(8px,1.2vh,16px)]` : NOTE}>
              {t(
                "Links made for Pier, Nuvio, Seanime, Sora, Aidoku, Mangayomi and LNReader work here. Android extensions do not work on the TV.",
              )}
            </p>
            {books && (
              <BpActionRow
                index={rows++}
                restoreKey="ext:books"
                name={t("Books from your own server")}
                note={t("Komga, Kavita or an OPDS feed. They open in More, under Books.")}
                action={t("Open")}
                onPress={() => setServers(true)}
              />
            )}
          </>
        )}

        {at === "lists" && (
          <>
            {!repos.length &&
              (!studio ? (
                <p className={NOTE}>{ready ? t("No repositories yet") : t("Loading…")}</p>
              ) : ready ? (
                <div data-bp-rail-row={rows++}>
                  <BpsEmptyState
                    icon={<List size={28} strokeWidth={1.8} />}
                    title={t("No repositories yet")}
                    action={
                      <BpsButton tone="primary" restoreKey="ext-empty:add" onSelect={goAdd}>
                        {t("Add by link")}
                      </BpsButton>
                    }
                  />
                </div>
              ) : (
                <BpRowsLoading />
              ))}
            {repos.map((repo) => (
              <BpActionRow
                index={rows++}
                key={`${repo.kind}|${repo.url}`}
                restoreKey={`list:${repo.url}`}
                name={repo.name}
                note={[
                  kindLabel(t, repo.kind),
                  formatLabel(t, repo.format),
                  t("{count} installed", { count: repo.installedCount }),
                  repo.host,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                action={
                  repo.updates > 0
                    ? t("{count} updates available", { count: repo.updates })
                    : t("{count} plugins", { count: repo.entries.length })
                }
                onPress={() => {
                  work.setMessage(null);
                  setOpen(`${repo.kind}|${repo.url}`);
                }}
              />
            ))}
          </>
        )}
      </BpRoom>

      {listed && (
        <BpExtensionList
          key={open}
          repo={listed}
          work={work}
          onInstalled={installed}
          onGone={() => {
            setOpen(null);
            setPane("lists");
          }}
          onBack={() => setOpen(null)}
        />
      )}
      {servers && (
        <BpBookSources returnKey="ext:books" onBack={() => setServers(false)} fromExtensions />
      )}
      {setting && (
        <PluginSettings
          key={pluginKey(setting)}
          plugin={setting}
          onFailed={(error) =>
            work.setMessage(
              t("This plugin's settings form failed to load: {error}", {
                error: errorText(t, error),
              }),
            )
          }
          onBack={() => setSetting(null)}
        />
      )}

      {trusting &&
        root &&
        createPortal(
          <BpConfirm
            width="760px"
            title={t("Add from this address?")}
            body={t(
              "{addresses}\n\nPier did not make it and has not checked it. Only go on if you trust the people behind it.",
              { addresses: trusting.join("\n") },
            )}
            cancelLabel={t("Cancel")}
            confirmLabel={t("Add")}
            onCancel={() => setTrusting(null)}
            onConfirm={() => {
              setTrusting(null);
              void add(splitRepoLinks(link));
            }}
          />,
          root,
        )}
      {actingOn &&
        root &&
        createPortal(
          <BpAddonActions
            title={actingOn.name}
            note={describe(actingOn)}
            actions={actionsFor(actingOn)}
            onClose={() => setActing(null)}
          />,
          root,
        )}
      {removing &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Remove {name}?", { name: removing.name })}
            body={t("You can add it again at any time.")}
            cancelLabel={t("Keep it")}
            confirmLabel={t("Remove")}
            onCancel={() => setRemoving(null)}
            onConfirm={() => {
              const plugin = removing;
              setRemoving(null);
              void run(plugin.id, async () => {
                await kindFor(plugin.kind).uninstall(plugin.id);
                return t("{name} was removed.", { name: plugin.name });
              });
            }}
          />,
          root,
        )}
    </>
  );
}

function PluginSettings({
  plugin,
  onFailed,
  onBack,
}: {
  plugin: PluginView;
  onFailed: (error: unknown) => void;
  onBack: () => void;
}) {
  const adapter = kindFor(plugin.kind);
  const [asked, setAsked] = useState<{
    fields: BpFormField[];
    start: Record<string, string | boolean>;
    raw: Parameters<NonNullable<typeof adapter.saveSettings>>[2];
  } | null>(null);

  useEffect(() => {
    let gone = false;
    adapter.settingsFields!(plugin.id).then(
      (raw) => {
        if (gone) return;
        const start = { ...adapter.settingsValues?.(plugin.id) };
        const fields = raw.map((field, i): BpFormField => {
          if (field.type === "header")
            return { type: "heading", key: `heading:${i}`, label: field.label };
          if (field.type === "info")
            return {
              type: "info",
              key: `info:${i}`,
              label: field.label,
            };
          if (field.type === "toggle") {
            start[field.key] ??= field.defaultValue === true;
            return {
              type: "toggle",
              key: field.key,
              label: field.label,
              note: field.description,
            };
          }
          if (field.type === "select") {
            start[field.key] ??= field.defaultValue ?? field.options[0]?.value ?? "";
            return {
              type: "choice",
              key: field.key,
              label: field.label,
              note: field.description,
              options: field.options,
            };
          }
          start[field.key] ??= field.defaultValue ?? "";
          return {
            type: "text",
            key: field.key,
            label: field.label,
            note: field.description,
            secret: field.isPassword,
            placeholder: field.placeholder,
          };
        });
        setAsked({ fields, start, raw });
      },
      (error) => {
        if (gone) return;
        onFailed(error);
        onBack();
      },
    );
    return () => {
      gone = true;
    };
    // One plugin per mount: the caller keys this on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <BpSettingsForm
      title={plugin.name}
      fields={asked?.fields ?? null}
      start={asked?.start ?? {}}
      returnKey={pluginKey(plugin)}
      onSave={(values) => adapter.saveSettings!(plugin.id, values, asked!.raw)}
      onBack={onBack}
    />
  );
}
