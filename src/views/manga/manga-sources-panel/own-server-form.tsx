import { CheckCircle2, Library, Loader2, Lock, Plus, Save, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { listEBookSources, saveEBookOwnServer } from "@/lib/ebook/sources";
import { listMangaSources, saveOwnMangaSource } from "@/lib/manga/sources";
import {
  OWN_SERVER_NAMES,
  problemText,
  problemValues,
  saveTestedServer,
  testOwnServer,
} from "@/lib/own-servers/connect";
import { problemOf } from "@/lib/own-servers/errors";
import {
  ownServer,
  saveOwnServer,
  ownServerSecret,
  type OwnServer,
  type OwnServerAuth,
  type OwnServerDraft,
} from "@/lib/own-servers/store";
import { INPUT, PRIMARY_BTN } from "./shared";

export type BookServerKind = "komga" | "kavita" | "opds";

const ADDRESS_HINT: Record<BookServerKind, string> = {
  komga: "http://192.168.1.20:25600",
  kavita: "http://192.168.1.20:5000",
  opds: "http://192.168.1.20:8080/opds",
};

const ABOUT: Record<BookServerKind, string> = {
  komga: "Your comics show up in Manga and your books in eBooks",
  kavita: "Your manga and comics show up in Manga and your books in eBooks",
  opds: "Any book or comic feed, from Calibre, Komga, Kavita and others",
};

const KEY_HELP: Record<BookServerKind, string> = {
  komga: "You can make a key in Komga under your account, API Keys.",
  kavita: "Your key is in Kavita under Settings, API Key.",
  opds: "",
};

/** One server can hold comics and books, so a new one goes in both lists. */
function list(server: OwnServer, editing: boolean): boolean {
  const manga = !editing || listMangaSources().some((source) => source.id === server.id);
  const books = !editing || listEBookSources().some((source) => source.id === server.id);
  const savedManga = !manga || !!saveOwnMangaSource(server);
  const savedBooks = !books || saveEBookOwnServer(server);
  return savedManga && savedBooks;
}

export function OwnServerForm({
  kind,
  editId,
  inputClass = INPUT,
  buttonClass = PRIMARY_BTN,
  onDone,
}: {
  kind: BookServerKind;
  editId?: string;
  inputClass?: string;
  buttonClass?: string;
  onDone: () => void;
}) {
  const t = useT();
  const [edit] = useState(() => (editId ? ownServer(editId) : undefined));
  const [name, setName] = useState(edit?.name ?? "");
  const [address, setAddress] = useState(edit?.baseUrl ?? "");
  const [auth, setAuth] = useState<OwnServerAuth>(edit?.auth ?? (kind === "opds" ? "none" : "key"));
  const [username, setUsername] = useState(edit?.username ?? "");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const keepsSecret = !!edit && edit.auth === auth && auth !== "none";
  const draft = (): OwnServerDraft => ({ kind, name, address, auth, username, secret });

  const run = async (save: boolean) => {
    if (busy) return;
    setResult(null);
    // A new name needs no connection, so it can be saved while the server is off.
    if (
      save &&
      edit &&
      !secret &&
      address.trim() === edit.baseUrl &&
      auth === edit.auth &&
      (auth !== "password" || username.trim() === edit.username)
    ) {
      const renamed = { ...edit, name: name.trim() || edit.name };
      saveOwnServer(renamed, ownServerSecret(edit.id));
      if (list(renamed, true)) onDone();
      else setResult({ ok: false, text: t("Could not save this server") });
      return;
    }
    setBusy(save ? "save" : "test");
    try {
      const tested = await testOwnServer(draft(), edit?.id);
      if (!save) {
        setResult({ ok: true, text: t("Connected to {name}", { name: tested.server.name }) });
      } else if (list(saveTestedServer(tested), !!edit)) {
        onDone();
      } else {
        setResult({ ok: false, text: t("Could not save this server") });
      }
    } catch (error) {
      setResult({
        ok: false,
        text: t(problemText(problemOf(error), kind, auth), problemValues(error, kind)),
      });
    } finally {
      setBusy(null);
    }
  };

  const changed = (set: (value: string) => void) => (value: string) => {
    set(value);
    setResult(null);
  };
  const other: OwnServerAuth = auth === "password" ? (kind === "opds" ? "none" : "key") : "password";

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        void run(true);
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t("Name (optional)")}
        aria-label={t("Name (optional)")}
        spellCheck={false}
        className={inputClass}
      />
      <input
        value={address}
        onChange={(e) => changed(setAddress)(e.target.value)}
        placeholder={ADDRESS_HINT[kind]}
        aria-label={t("Server address")}
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={inputClass}
      />

      {auth !== "none" && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-edge-soft bg-canvas/50 p-3">
          <div className="flex items-center gap-2 text-ink-muted">
            <Lock size={14} />
            <span className="text-[12.5px] font-semibold">
              {auth === "key" ? t("API key") : t("Sign in")}
            </span>
          </div>
          {auth === "password" && (
            <input
              value={username}
              onChange={(e) => changed(setUsername)(e.target.value)}
              placeholder={kind === "komga" ? t("Email") : t("Username")}
              aria-label={kind === "komga" ? t("Email") : t("Username")}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={inputClass}
            />
          )}
          <input
            value={secret}
            onChange={(e) => changed(setSecret)(e.target.value)}
            placeholder={
              keepsSecret
                ? t("Leave empty to keep the saved one")
                : auth === "key"
                  ? t("API key")
                  : t("Password")
            }
            aria-label={auth === "key" ? t("API key") : t("Password")}
            type="password"
            autoComplete="off"
            className={inputClass}
          />
          {auth === "key" && KEY_HELP[kind] && (
            <p className="text-[12.5px] leading-relaxed text-ink-subtle">{t(KEY_HELP[kind])}</p>
          )}
        </div>
      )}
      {kind !== "kavita" && (
        <button
          type="button"
          onClick={() => {
            setAuth(other);
            setSecret("");
            setResult(null);
          }}
          className="self-start text-[13px] font-medium text-ink-subtle transition-colors hover:text-ink"
        >
          {other === "none"
            ? t("This feed needs no sign-in")
            : other === "key"
              ? t("Use an API key instead")
              : t("This server needs a username and password")}
        </button>
      )}

      {result && (
        <p
          role="status"
          className={`flex items-center gap-1.5 text-[13px] font-medium ${
            result.ok ? "text-accent" : "text-danger"
          }`}
        >
          {result.ok ? (
            <CheckCircle2 size={15} className="shrink-0" />
          ) : (
            <XCircle size={15} className="shrink-0" />
          )}
          {result.text}
        </p>
      )}

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => void run(false)}
          disabled={busy !== null}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-raised text-[14.5px] font-semibold text-ink-muted ring-1 ring-edge-soft transition-all hover:text-ink active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100"
        >
          {busy === "test" ? (
            <Loader2 size={16} className="animate-spin motion-reduce:animate-none" />
          ) : (
            <CheckCircle2 size={16} />
          )}
          {t("Test connection")}
        </button>
        <button type="submit" disabled={busy !== null} className={`flex-1 ${buttonClass}`}>
          {busy === "save" ? (
            <Loader2 size={17} className="animate-spin motion-reduce:animate-none" />
          ) : edit ? (
            <Save size={17} strokeWidth={2.2} />
          ) : (
            <Plus size={17} strokeWidth={2.4} />
          )}
          {edit ? t("Save") : t("Add server")}
        </button>
      </div>
    </form>
  );
}

const KINDS: readonly BookServerKind[] = ["komga", "kavita", "opds"];

/** The cards that add a server, drawn with the look of the page they sit on. */
export function OwnServerCards({
  cardClass,
  rowClass,
  iconClass,
  plusClass,
  inputClass,
  buttonClass,
}: {
  cardClass: string;
  rowClass: string;
  iconClass: string;
  plusClass: string;
  inputClass?: string;
  buttonClass?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState<BookServerKind | null>(null);
  return KINDS.map(
    (kind): ReactNode => (
      <div
        key={kind}
        className={`transition-all ${open === kind ? "ring-edge" : "hover:ring-edge"} ${cardClass}`}
      >
        <button
          type="button"
          aria-expanded={open === kind}
          onClick={() => setOpen((now) => (now === kind ? null : kind))}
          className={rowClass}
        >
          <span className={iconClass}>
            <Library size={20} aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[16px] font-semibold text-ink">
              {kind === "opds" ? t("OPDS feed") : OWN_SERVER_NAMES[kind]}
            </span>
            <span className="truncate text-[13px] text-ink-muted">{t(ABOUT[kind])}</span>
          </span>
          <span className={plusClass}>
            <Plus
              size={18}
              strokeWidth={2.4}
              className={`transition-transform ${open === kind ? "rotate-45" : ""}`}
            />
          </span>
        </button>
        {open === kind && (
          <div className="harbor-rise border-t border-edge-soft p-5">
            <OwnServerForm
              kind={kind}
              inputClass={inputClass}
              buttonClass={buttonClass}
              onDone={() => setOpen(null)}
            />
          </div>
        )}
      </div>
    ),
  );
}
