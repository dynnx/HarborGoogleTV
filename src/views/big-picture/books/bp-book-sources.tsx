import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { pushBigPicture } from "@/lib/big-picture";
import {
  isOwnServerSource,
  listEBookSources,
  removeEBookSource,
  saveEBookOwnServer,
  subscribeEBookSources,
  type EBookSource,
} from "@/lib/ebook/sources";
import {
  ownServer,
  shownAddress,
  type OwnServer,
  type OwnServerKind,
} from "@/lib/own-servers/store";
import { BpAddonActions } from "../addons/bp-addon-dialogs";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpRoom, bpRootElement, HEADING } from "../extensions/bp-room";
import { BpServerForm } from "../extensions/bp-server-form";

const OWN: { kind: OwnServerKind; name: string; note: string }[] = [
  { kind: "komga", name: "Komga", note: "Books from your own Komga server." },
  { kind: "kavita", name: "Kavita", note: "Books from your own Kavita server." },
  { kind: "opds", name: "OPDS feed", note: "Books from any server with an OPDS address." },
];

export function useBookSources(): EBookSource[] {
  const [sources, setSources] = useState(listEBookSources);
  useEffect(() => subscribeEBookSources(() => setSources(listEBookSources())), []);
  return sources;
}

/** Where books come from: your own servers here, websites by way of Extensions. */
export function BpBookSources({
  note,
  returnKey,
  onBack,
  fromExtensions,
}: {
  note?: string;
  returnKey?: string;
  onBack?: () => void;
  /** Opened from Extensions, so there is no need for a way back to it. */
  fromExtensions?: boolean;
}) {
  const t = useBpT();
  const sources = useBookSources();
  const [form, setForm] = useState<{ kind: OwnServerKind; edit?: OwnServer } | null>(null);
  const [acting, setActing] = useState<EBookSource | null>(null);
  const [removing, setRemoving] = useState<EBookSource | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const root = bpRootElement();
  const address = (source: EBookSource) =>
    isOwnServerSource(source.kind) ? shownAddress(source.location) : source.location;

  let rows = 0;
  return (
    <>
      <BpRoom
        title={t("Where books come from")}
        note={
          note ??
          t("Read books from your own server, or add a list of book websites as an extension.")
        }
        status={message}
        hidden={!!form}
        returnKey={returnKey}
        onBack={onBack}
      >
        {sources.map((source) => (
          <BpActionRow
            index={rows++}
            key={source.id}
            restoreKey={`book-source:${source.id}`}
            name={source.name}
            note={address(source)}
            action={t("Manage")}
            onPress={() => setActing(source)}
          />
        ))}
        {sources.length > 0 && <h2 className={HEADING}>{t("Add more")}</h2>}
        {OWN.map((own) => (
          <BpActionRow
            index={rows++}
            key={own.kind}
            restoreKey={`book-own:${own.kind}`}
            name={t(own.name)}
            note={t(own.note)}
            action={t("Connect")}
            onPress={() => setForm({ kind: own.kind })}
          />
        ))}
        {!fromExtensions && (
          <BpActionRow
            index={rows++}
            restoreKey="book-extensions"
            name={t("Extensions")}
            note={t("Book lists made for LNReader work here. Add one by link.")}
            action={t("Open")}
            onPress={() => pushBigPicture({ kind: "more-extensions" })}
          />
        )}
      </BpRoom>
      {form && (
        <BpServerForm
          kind={form.kind}
          edit={form.edit}
          returnKey={form.edit ? `book-source:${form.edit.id}` : `book-own:${form.kind}`}
          onSaved={(saved) => {
            if (!saveEBookOwnServer(saved)) return false;
            setMessage(t("{name} is ready. Find it in More, under Books.", { name: saved.name }));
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
            note={address(acting)}
            actions={[
              ...(ownServer(acting.id)
                ? [
                    {
                      key: "edit",
                      label: t("Edit"),
                      run: () => {
                        const edit = ownServer(acting.id);
                        if (edit) setForm({ kind: edit.kind, edit });
                      },
                    },
                  ]
                : []),
              { key: "remove", label: t("Remove"), run: () => setRemoving(acting) },
            ]}
            onClose={() => setActing(null)}
          />,
          root,
        )}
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
              removeEBookSource(removing.id);
              setRemoving(null);
              setMessage(t("{name} was removed.", { name: removing.name }));
            }}
          />,
          root,
        )}
    </>
  );
}
