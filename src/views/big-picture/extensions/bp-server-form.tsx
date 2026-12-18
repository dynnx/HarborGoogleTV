import { useState } from "react";
import {
  OWN_SERVER_NAMES,
  problemText,
  problemValues,
  saveTestedServer,
  testOwnServer,
} from "@/lib/own-servers/connect";
import { problemOf } from "@/lib/own-servers/errors";
import {
  ownServerSecret,
  saveOwnServer,
  type OwnServer,
  type OwnServerAuth,
  type OwnServerKind,
} from "@/lib/own-servers/store";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpsButton, BpsButtonRow, BpsSegmentedPills, useBpStudio } from "../studio";
import { BpField, BpPhoneChip, BpRoom, NOTE, useBpWork } from "./bp-room";

const ADDRESS: Record<OwnServerKind, string> = {
  komga: "http://192.168.1.20:25600",
  kavita: "http://192.168.1.20:5000",
  opds: "http://192.168.1.20:8080/opds",
  audiobookshelf: "http://192.168.1.20:13378",
};

const WAYS: Record<OwnServerKind, OwnServerAuth[]> = {
  komga: ["key", "password"],
  kavita: ["key"],
  opds: ["none", "password"],
  audiobookshelf: ["password", "key"],
};

const WAY_NAMES: Record<OwnServerAuth, string> = {
  none: "No sign-in",
  password: "Name and password",
  key: "API key",
};

const HELP: Partial<Record<OwnServerKind, string>> = {
  komga: "You can make a key in Komga under your account, API Keys.",
  kavita: "Your key is in Kavita under Settings, API Key.",
};

/** Connects or changes one of your own servers. Nothing is kept until it answered. */
export function BpServerForm({
  kind,
  edit,
  returnKey,
  onSaved,
  onBack,
}: {
  kind: OwnServerKind;
  edit?: OwnServer;
  returnKey: string;
  /** False when the server could not be put in its list. */
  onSaved: (server: OwnServer) => boolean;
  onBack: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [name, setName] = useState(edit?.name ?? "");
  const [address, setAddress] = useState(edit?.baseUrl ?? "");
  const [auth, setAuth] = useState<OwnServerAuth>(edit?.auth ?? WAYS[kind][0]);
  const [username, setUsername] = useState(edit?.username ?? "");
  const [secret, setSecret] = useState("");
  const { busy, run, status } = useBpWork((error) =>
    t(problemText(problemOf(error), kind, auth), problemValues(error, kind)),
  );

  const shownName = kind === "opds" ? t("OPDS feed") : OWN_SERVER_NAMES[kind];
  const keepsSecret = !!edit && edit.auth === auth && auth !== "none";
  const ready =
    !!address.trim() &&
    (auth === "none" || !!secret || keepsSecret) &&
    (auth !== "password" || !!username.trim() || keepsSecret);

  const finish = (server: OwnServer): string | null => {
    if (!onSaved(server)) return t("Could not save this server");
    onBack();
    return null;
  };

  const connect = () => {
    if (!ready) return;
    void run("save", async () => {
      // A new name needs no connection, so it can be saved while the server is off.
      if (
        edit &&
        !secret &&
        address.trim() === edit.baseUrl &&
        auth === edit.auth &&
        (auth !== "password" || username.trim() === edit.username)
      ) {
        const renamed = { ...edit, name: name.trim() || edit.name };
        saveOwnServer(renamed, ownServerSecret(edit.id));
        return finish(renamed);
      }
      return finish(
        saveTestedServer(
          await testOwnServer({ kind, name, address, auth, username, secret }, edit?.id),
        ),
      );
    });
  };

  const pickWay = (way: OwnServerAuth) => {
    setAuth(way);
    setSecret("");
  };

  let rows = 0;
  return (
    <BpRoom
      title={
        edit ? t("Edit {name}", { name: edit.name }) : t("Connect {name}", { name: shownName })
      }
      note={
        kind === "audiobookshelf"
          ? t("Your password is only used to sign in. Harbor does not keep it.")
          : t("Pick a box, press OK, then type with the remote or your phone.")
      }
      status={status}
      returnKey={returnKey}
      onBack={onBack}
    >
      <BpField
        index={rows++}
        label={t("Server address")}
        value={address}
        placeholder={ADDRESS[kind]}
        onChange={setAddress}
      />
      {WAYS[kind].length > 1 && (
        <div data-bp-rail-row={rows++}>
          {studio ? (
            <BpsSegmentedPills
              tabs={WAYS[kind].map((way) => ({ id: way, label: t(WAY_NAMES[way]) }))}
              value={auth}
              onChange={pickWay}
              label={t("Sign in")}
              restoreKey="server-way"
            />
          ) : (
            <BpChipRow>
              {WAYS[kind].map((way) => (
                <BpChip
                  key={way}
                  label={t(WAY_NAMES[way])}
                  selected={auth === way}
                  restoreKey={`server-way:${way}`}
                  onSelect={() => pickWay(way)}
                />
              ))}
            </BpChipRow>
          )}
        </div>
      )}
      {auth === "password" && (
        <BpField
          index={rows++}
          label={kind === "komga" ? t("Email") : t("Username")}
          value={username}
          placeholder=""
          onChange={setUsername}
        />
      )}
      {auth !== "none" && (
        <BpField
          index={rows++}
          label={auth === "key" ? t("API key") : t("Password")}
          value={secret}
          placeholder={keepsSecret ? t("Leave empty to keep the saved one") : ""}
          secret
          onChange={setSecret}
        />
      )}
      {auth === "key" && HELP[kind] && <p className={NOTE}>{t(HELP[kind])}</p>}
      <BpField
        index={rows++}
        label={t("Name (optional)")}
        value={name}
        placeholder={shownName}
        onChange={setName}
        onSubmit={connect}
      />
      <div data-bp-rail-row={rows++} className={studio ? "pt-[clamp(6px,1.2vh,16px)]" : undefined}>
        {studio ? (
          <BpsButtonRow wrap>
            <BpsButton tone="primary" disabled={!ready} restoreKey="server:save" onSelect={connect}>
              {busy ? t("Connecting…") : edit ? t("Save") : t("Connect")}
            </BpsButton>
            <BpPhoneChip button />
          </BpsButtonRow>
        ) : (
          <BpChipRow>
            <BpChip
              label={busy ? t("Connecting…") : edit ? t("Save") : t("Connect")}
              disabled={!ready}
              restoreKey="server:save"
              onSelect={connect}
            />
            <BpPhoneChip />
          </BpChipRow>
        )}
      </div>
    </BpRoom>
  );
}
