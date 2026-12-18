import { useState } from "react";
import { createPortal } from "react-dom";
import { languageName } from "@/lib/manga/model";
import { kindFor, type EntryView, type PluginKind, type RepoView } from "@/lib/plugins";
import { filterPluginList, listLanguages } from "@/lib/plugins/list-filter";
import { entryKindLabel, skippedText } from "@/views/settings/plugins-panel/copy";
import { BpAddonRow } from "../addons/bp-addon-row";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpField, BpRoom, bpRootElement, HEADING, NOTE, type useBpWork } from "./bp-room";

/** Lists of hundreds of websites, where having all of them would only make every search slow. */
const PICK_ONE_BY_ONE = new Set(["lnreader", "aidoku"]);
const STEP = 40;

/** What one list offers, and what can be done with the whole of it. */
export function BpExtensionList({
  repo,
  work,
  onInstalled,
  onGone,
  onBack,
}: {
  repo: RepoView;
  work: ReturnType<typeof useBpWork>;
  onInstalled: (kind: PluginKind) => void;
  onGone: () => void;
  onBack: () => void;
}) {
  const t = useBpT();
  const { busy, run } = work;
  const adapter = kindFor(repo.kind);
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [room, setRoom] = useState(STEP);
  const [leaving, setLeaving] = useState(false);
  const [dropping, setDropping] = useState<EntryView | null>(null);
  const root = bpRootElement();

  const pending = repo.entries.filter((e) => !e.installed && !e.repoDisabled);
  const updatable = repo.entries.filter((e) => e.updateAvailable && e.installedId);
  const languages = listLanguages(repo.entries);
  const found = filterPluginList(repo.entries, query, language);

  const installAll = () =>
    run("all", async () => {
      let landed = 0;
      let failure: unknown = null;
      if (adapter.installAll) {
        await adapter.installAll(repo.url, (done, total) =>
          work.setMessage(t("Installing {done} of {total}", { done, total })),
        );
        landed = pending.length;
      } else
        for (const [done, entry] of pending.entries()) {
          work.setMessage(t("Installing {done} of {total}", { done, total: pending.length }));
          try {
            await adapter.install(repo.url, entry.id);
            landed += 1;
          } catch (error) {
            failure ??= error;
          }
        }
      if (!landed && failure) throw failure;
      onInstalled(repo.kind);
      return t("{count} installed", { count: landed });
    });

  const press = (entry: EntryView) => {
    if (entry.installed && entry.updateAvailable && entry.installedId && adapter.update)
      return run(entry.id, async () => {
        await adapter.update!(entry.installedId!);
        return t("{name} is up to date.", { name: entry.name });
      });
    if (entry.installed) return setDropping(entry);
    return run(entry.id, async () => {
      await adapter.install(repo.url, entry.id);
      onInstalled(entry.format === "seanime-manga" ? "manga" : repo.kind);
      return repo.kind === "ebook"
        ? t("{name} is ready. Find it in More, under Books.", { name: entry.name })
        : t("{name} is ready.", { name: entry.name });
    });
  };

  const noteFor = (entry: EntryView): string =>
    [
      entry.repoDisabled ? t("Turned off by its repository.") : null,
      entryKindLabel(t, entry.format),
      entry.nsfw ? "18+" : null,
      languagesText(entry.lang, t("All languages")),
      entry.description,
    ]
      .filter(Boolean)
      .join(" · ");

  let rows = 0;
  return (
    <BpRoom
      title={repo.name}
      note={`${repo.url}${repo.skipped ? ` · ${skippedText(t, repo.skipped)}` : ""}`}
      status={
        work.status ??
        (repo.error ? t("Could not reach this repository. Installed plugins keep working.") : null)
      }
      returnKey={`list:${repo.url}`}
      onBack={onBack}
    >
      <div data-bp-rail-row={rows++}>
        <BpChipRow>
          {updatable.length > 0 && adapter.update && (
            <BpChip
              label={t("Update all")}
              restoreKey="ext-list:update"
              onSelect={() =>
                void run("update", async () => {
                  for (const e of updatable) await adapter.update!(e.installedId!);
                  return t("Everything here is up to date.");
                })
              }
            />
          )}
          {pending.length > 1 && !repo.foreign && !PICK_ONE_BY_ONE.has(repo.format) && (
            <BpChip
              label={t("Install all")}
              restoreKey="ext-list:all"
              onSelect={() => void installAll()}
            />
          )}
          <BpChip
            label={t("Refresh")}
            restoreKey="ext-list:refresh"
            onSelect={() =>
              void run("refresh", async () => {
                await adapter.refreshRepo(repo.url);
                return t("Looked again just now.");
              })
            }
          />
          <BpChip
            label={t("Remove this list")}
            restoreKey="ext-list:remove"
            onSelect={() => setLeaving(true)}
          />
        </BpChipRow>
      </div>
      {repo.entries.length > STEP && (
        <BpField
          index={rows++}
          label={t("Search")}
          value={query}
          placeholder={t("Name")}
          onChange={(next) => {
            setQuery(next);
            setRoom(STEP);
          }}
        />
      )}
      {languages.length > 1 && (
        <div data-bp-rail-row={rows++}>
          <BpChipRow>
            <BpChip
              label={t("All languages")}
              selected={!language}
              restoreKey="ext-lang:"
              onSelect={() => setLanguage("")}
            />
            {languages.map((code) => (
              <BpChip
                key={code}
                label={languageName(code)}
                selected={language === code}
                restoreKey={`ext-lang:${code}`}
                onSelect={() => {
                  setLanguage(code);
                  setRoom(STEP);
                }}
              />
            ))}
          </BpChipRow>
        </div>
      )}
      <h2 className={HEADING}>{t("{count} plugins", { count: found.length })}</h2>
      {!found.length && <p className={NOTE}>{t("This repository lists no plugins.")}</p>}
      {found.slice(0, room).map((entry) => (
        <BpAddonRow
          index={rows++}
          key={entry.id}
          restoreKey={`ext-entry:${entry.id}`}
          id={entry.id}
          name={entry.name}
          logo={entry.icon ?? null}
          note={noteFor(entry)}
          action={
            busy === entry.id
              ? t("Working…")
              : entry.updateAvailable
                ? t("Update")
                : entry.installed
                  ? t("Installed")
                  : t("Install")
          }
          dim={entry.repoDisabled}
          busy={entry.repoDisabled}
          onPress={() => void press(entry)}
        />
      ))}
      {found.length > room && (
        <BpActionRow
          index={rows++}
          restoreKey="ext-list:more"
          name={t("Show more")}
          note={t("{count} more", { count: found.length - room })}
          action=""
          onPress={() => setRoom((n) => n + STEP)}
        />
      )}
      {leaving &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Remove {name}?", { name: repo.name })}
            body={
              repo.installedCount > 0
                ? t("This also removes the {count} extensions you installed from it.", {
                    count: repo.installedCount,
                  })
                : t("You can add it again at any time.")
            }
            cancelLabel={t("Keep it")}
            confirmLabel={t("Remove")}
            onCancel={() => setLeaving(false)}
            onConfirm={() => {
              setLeaving(false);
              void run("remove", async () => {
                await adapter.removeRepo(repo.url);
                onGone();
                return t("{name} was removed.", { name: repo.name });
              });
            }}
          />,
          root,
        )}
      {dropping &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Remove {name}?", { name: dropping.name })}
            body={t("You can add it again at any time.")}
            cancelLabel={t("Keep it")}
            confirmLabel={t("Remove")}
            onCancel={() => setDropping(null)}
            onConfirm={() => {
              const entry = dropping;
              setDropping(null);
              void run(entry.id, async () => {
                await adapter.uninstall(entry.installedId!);
                return t("{name} was removed.", { name: entry.name });
              });
            }}
          />,
          root,
        )}
    </BpRoom>
  );
}

function languagesText(codes: string[], all: string): string {
  if (!codes.length) return "";
  if (codes.some((code) => ["all", "multi", "*", "any"].includes(code.toLowerCase()))) return all;
  return codes.slice(0, 3).map(languageName).join(", ");
}
