import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import {
  problemText,
  problemValues,
  saveTestedServer,
  testOwnServer,
} from "@/lib/own-servers/connect";
import { problemOf } from "@/lib/own-servers/errors";
import {
  ownServers,
  ownServerSecret,
  removeOwnServer,
  saveOwnServer,
  subscribeOwnServers,
  type OwnServer,
} from "@/lib/own-servers/store";
import { LoaderCircle, Pencil, Plus, Trash2 } from "../icons";
import { SettingRow, SettingsModal } from "../kit";
import { ROW_DESC, RowNote, Section } from "../shared";
import { SButton } from "../ui";
import { BusyButton, FIELD, FieldBlock } from "./home-servers-tab";

const KIND = "audiobookshelf";

export function AudiobookServers() {
  const t = useT();
  const [servers, setServers] = useState(() => ownServers(KIND));
  const [editing, setEditing] = useState<OwnServer | "new" | null>(null);
  const [removing, setRemoving] = useState<OwnServer | null>(null);
  useEffect(() => subscribeOwnServers(() => setServers(ownServers(KIND))), []);
  return (
    <>
      <Section
        title={t("Audiobooks")}
        subtitle={t(
          "Connect Audiobookshelf to listen to your audiobooks and podcasts. They show up in your library under Audiobooks.",
        )}
      >
        {servers.map((server) => (
          <SettingRow key={server.id} wide label={server.name} desc={server.baseUrl}>
            <div className="flex flex-wrap items-center gap-2.5">
              <TestButton server={server} />
              <SButton onClick={() => setEditing(server)}>
                <Pencil size={18} />
                {t("Edit")}
              </SButton>
              <SButton variant="danger" onClick={() => setRemoving(server)}>
                <Trash2 size={18} />
                {t("Remove")}
              </SButton>
            </div>
          </SettingRow>
        ))}
        <SettingRow
          label={
            servers.length === 0
              ? t("No Audiobookshelf server connected")
              : t("Add another Audiobookshelf server")
          }
          desc={t("Where you stopped listening is kept on your server.")}
        >
          <SButton variant="primary" onClick={() => setEditing("new")}>
            <Plus size={18} />
            {t("Connect server")}
          </SButton>
        </SettingRow>
      </Section>
      {editing && (
        <Editor value={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <SettingsModal
          open
          onClose={() => setRemoving(null)}
          width={520}
          title={t("Remove {name}?", { name: removing.name })}
          sub={t("Your books and where you stopped stay on the server.")}
          actions={
            <>
              <SButton onClick={() => setRemoving(null)}>{t("Cancel")}</SButton>
              <SButton
                variant="danger"
                onClick={() => {
                  removeOwnServer(removing.id);
                  setRemoving(null);
                }}
              >
                {t("Remove server")}
              </SButton>
            </>
          }
        >
          <p className={`max-w-[70ch] ${ROW_DESC}`}>{removing.baseUrl}</p>
        </SettingsModal>
      )}
    </>
  );
}

function TestButton({ server }: { server: OwnServer }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const test = async () => {
    setBusy(true);
    setResult("");
    try {
      const tested = await testOwnServer(
        { kind: KIND, name: server.name, address: server.baseUrl, auth: "key" },
        server.id,
      );
      // Signing in may have renewed the saved token.
      saveTestedServer(tested);
      setResult(t("Connected"));
    } catch (error) {
      setResult(t(problemText(problemOf(error), KIND, "saved"), problemValues(error, KIND)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {result && (
        <span role="status" className={ROW_DESC}>
          {result}
        </span>
      )}
      <BusyButton busy={busy} onClick={() => void test()}>
        {busy && <LoaderCircle className="animate-spin" size={18} />}
        {t("Test connection")}
      </BusyButton>
    </>
  );
}

function Editor({ value, onClose }: { value?: OwnServer; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(value?.name ?? "");
  const [address, setAddress] = useState(value?.baseUrl ?? "");
  const [auth, setAuth] = useState<"password" | "key">("password");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState("");

  const run = async (save: boolean) => {
    setResult("");
    const keeps = !!value && !secret && !username.trim();
    // A new name needs no connection, so it can be saved while the server is off.
    if (save && keeps && address.trim() === value.baseUrl) {
      saveOwnServer({ ...value, name: name.trim() || value.name }, ownServerSecret(value.id));
      onClose();
      return;
    }
    setBusy(save ? "save" : "test");
    // With nothing typed, the sign-in that is already saved is the one to try.
    const how = keeps ? "key" : auth;
    try {
      const tested = await testOwnServer(
        { kind: KIND, name, address, auth: how, username, secret },
        value?.id,
      );
      if (save) {
        saveTestedServer(tested);
        onClose();
      } else {
        if (keeps) saveTestedServer(tested);
        setResult(t("Connected to {name}", { name: tested.server.name }));
      }
    } catch (error) {
      setResult(t(problemText(problemOf(error), KIND, how), problemValues(error, KIND)));
    } finally {
      setBusy(null);
    }
  };
  const ready = !!address.trim() && (!!value || !!secret);

  return (
    <SettingsModal
      open
      onClose={onClose}
      width={640}
      title={value ? t("Edit Audiobookshelf") : t("Connect Audiobookshelf")}
      sub={t("Your password is only used to sign in. Harbor does not keep it.")}
      actions={
        <>
          <SButton onClick={onClose}>{t("Cancel")}</SButton>
          <BusyButton
            busy={busy === "test"}
            disabled={!ready || busy !== null}
            onClick={() => void run(false)}
          >
            {t("Test connection")}
          </BusyButton>
          <BusyButton
            variant="primary"
            busy={busy === "save"}
            disabled={!ready || busy !== null}
            onClick={() => void run(true)}
          >
            {busy === "save" ? t("Connecting…") : value ? t("Save") : t("Connect")}
          </BusyButton>
        </>
      }
    >
      <FieldBlock label={t("Server address")}>
        <input
          className={FIELD}
          value={address}
          placeholder="http://192.168.1.20:13378"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => setAddress(event.target.value)}
        />
      </FieldBlock>
      <FieldBlock label={t("Name (optional)")}>
        <input
          className={FIELD}
          value={name}
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
        />
      </FieldBlock>
      {value && <p className={ROW_DESC}>{t("Leave the sign-in empty to keep the saved one.")}</p>}
      {auth === "password" && (
        <FieldBlock label={t("Username")}>
          <input
            className={FIELD}
            value={username}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setUsername(event.target.value)}
          />
        </FieldBlock>
      )}
      <FieldBlock label={auth === "password" ? t("Password") : t("API key")}>
        <input
          className={FIELD}
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
        />
      </FieldBlock>
      <div>
        <SButton
          onClick={() => {
            setAuth(auth === "password" ? "key" : "password");
            setUsername("");
            setSecret("");
          }}
        >
          {auth === "password"
            ? t("Use an API key instead")
            : t("Use a username and password instead")}
        </SButton>
      </div>
      {result && (
        <div role="status">
          <RowNote>{result}</RowNote>
        </div>
      )}
    </SettingsModal>
  );
}
