import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpsButton, BpsButtonRow, useBpStudio } from "../studio";
import {
  BpField,
  BpPhoneChip,
  BpPick,
  BpRoom,
  BpRowsLoading,
  bpRootElement,
  BpSetRow,
  HEADING,
  NOTE,
  type BpPickOption,
} from "./bp-room";

type Base = { key: string; label: string; note?: string };
export type BpFormField =
  | (Base & { type: "heading" })
  | (Base & { type: "info" })
  | (Base & { type: "toggle"; warning?: string })
  | (Base & { type: "choice"; options: BpPickOption[] })
  | (Base & { type: "text"; secret?: boolean; placeholder?: string });

type Values = Record<string, string | boolean>;

/** The questions an add-on asks about itself, as rows a remote can walk. */
export function BpSettingsForm({
  title,
  fields,
  start,
  shown = () => true,
  returnKey,
  onSave,
  onBack,
}: {
  title: string;
  fields: BpFormField[] | null;
  start: Values;
  shown?: (key: string, values: Values) => boolean;
  returnKey: string;
  onSave: (values: Values) => Promise<void>;
  onBack: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [values, setValues] = useState<Values>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<Extract<BpFormField, { type: "choice" }> | null>(null);
  const [asking, setAsking] = useState<Extract<BpFormField, { type: "toggle" }> | null>(null);
  const root = bpRootElement();
  const given = useRef(start);
  given.current = start;
  // An add-on can take a moment to say what it asks for.
  useEffect(() => {
    if (fields) setValues(given.current);
  }, [fields]);
  const set = (key: string, value: string | boolean) =>
    setValues((now) => ({ ...now, [key]: value }));

  const save = async () => {
    if (busy || !fields) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(values);
      onBack();
    } catch {
      setError(t("That did not work. Try again."));
      setBusy(false);
    }
  };

  let rows = 1;
  return (
    <BpRoom
      title={title}
      note={t("Settings this plugin asked for. They stay on this TV.")}
      status={fields || studio ? error : t("Loading…")}
      returnKey={returnKey}
      onBack={onBack}
    >
      <div data-bp-rail-row={0}>
        {studio ? (
          <BpsButtonRow wrap>
            <BpsButton tone="primary" autofocus onSelect={() => void save()}>
              {busy ? t("Saving…") : t("Save")}
            </BpsButton>
            {fields?.some((f) => f.type === "text") && <BpPhoneChip button />}
          </BpsButtonRow>
        ) : (
          <BpChipRow>
            <BpChip
              label={busy ? t("Saving…") : t("Save")}
              autofocus
              onSelect={() => void save()}
            />
            {fields?.some((f) => f.type === "text") && <BpPhoneChip />}
          </BpChipRow>
        )}
      </div>
      {studio && !fields && <BpRowsLoading />}
      {fields
        ?.filter((field) => shown(field.key, values))
        .map((field) => {
          if (field.type === "heading")
            return (
              <h2 key={field.key} className={HEADING}>
                {field.label}
              </h2>
            );
          if (field.type === "info")
            return (
              <p key={field.key} className={NOTE}>
                {field.note || field.label}
              </p>
            );
          if (field.type === "toggle")
            return (
              <BpSetRow
                key={field.key}
                index={rows++}
                restoreKey={`set:${field.key}`}
                name={field.label}
                note={field.note}
                on={values[field.key] === true}
                onPress={() => {
                  if (values[field.key] !== true && field.warning) setAsking(field);
                  else set(field.key, values[field.key] !== true);
                }}
              />
            );
          if (field.type === "choice")
            return (
              <BpSetRow
                key={field.key}
                index={rows++}
                restoreKey={`set:${field.key}`}
                name={field.label}
                note={field.note}
                value={field.options.find((o) => o.value === values[field.key])?.label ?? ""}
                onPress={() => setPicking(field)}
              />
            );
          return (
            <Fragment key={field.key}>
              <BpField
                index={rows++}
                label={field.label}
                value={String(values[field.key] ?? "")}
                placeholder={field.placeholder ?? ""}
                secret={field.secret}
                onChange={(value) => set(field.key, value)}
              />
              {field.note && <p className={NOTE}>{field.note}</p>}
            </Fragment>
          );
        })}
      {picking &&
        root &&
        createPortal(
          <BpPick
            title={picking.label}
            options={picking.options}
            value={String(values[picking.key] ?? "")}
            onPick={(value) => set(picking.key, value)}
            onClose={() => setPicking(null)}
          />,
          root,
        )}
      {asking &&
        root &&
        createPortal(
          <BpConfirm
            title={asking.label}
            body={asking.warning ?? ""}
            cancelLabel={t("Cancel")}
            confirmLabel={t("Turn on")}
            onCancel={() => setAsking(null)}
            onConfirm={() => {
              set(asking.key, true);
              setAsking(null);
            }}
          />,
          root,
        )}
    </BpRoom>
  );
}
