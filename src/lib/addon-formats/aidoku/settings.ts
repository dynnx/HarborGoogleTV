import { object, text, type AddonField } from "../shared/text";
import type { Setting } from "./runtime/host";
import type { AidokuPackage } from "./package";

// Aidoku's settings screens are lists of typed rows, sometimes nested in groups and pages. Harbor
// shows the ones that hold a value: switches, choices and text.

type Row = Record<string, unknown>;

const MAX_CHOICES_AS_SWITCHES = 12;
const EVERY = { value: "*", label: "All languages" };

function rows(items: unknown, depth = 0): Row[] {
  if (!Array.isArray(items) || depth > 6) return [];
  return items.flatMap((item) => {
    const row = object(item);
    if (!row) return [];
    return row.items ? rows(row.items, depth + 1) : typeof row.key === "string" ? [row] : [];
  });
}

const texts = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];

function choices(row: Row): { label: string; value: string }[] {
  const values = texts(row.values ?? row.options);
  const titles = texts(row.titles);
  return values
    .slice(0, 500)
    .map((value, i) => ({ value, label: titles[i] || value || "Default" }));
}

const languageName = (code: string): string => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export function aidokuFields(source: AidokuPackage): AddonField[] {
  const out: AddonField[] = [];
  if (source.info.languages.length > 1)
    out.push({
      key: "languages",
      label: "Language",
      type: "select",
      defaultValue: firstLanguage(source),
      options: [
        ...(source.config.languageSelectType === "single" ? [] : [EVERY]),
        ...source.info.languages.map((value) => ({ value, label: languageName(value) })),
      ],
    });
  if (source.info.urls.length > 1 && source.config.allowsBaseUrlSelect === true)
    out.push({
      key: "url",
      label: "Website address",
      type: "select",
      defaultValue: source.info.urls[0]!,
      options: source.info.urls.map((value) => ({ value, label: value })),
    });
  for (const row of rows(source.settings)) {
    const key = row.key as string;
    if (out.some((f) => f.key === key)) continue;
    const label = text(row.title, 120) ?? key;
    const base = { key, label, description: text(row.subtitle, 300) };
    const options = choices(row);
    if (row.type === "switch")
      out.push({ ...base, type: "toggle", defaultValue: row.default === true });
    else if (row.type === "text")
      out.push({
        ...base,
        type: "text",
        defaultValue: text(row.default) ?? "",
        ...(row.secure === true && { isPassword: true }),
      });
    else if ((row.type === "select" || row.type === "picker") && options.length)
      out.push({
        ...base,
        type: "select",
        defaultValue: typeof row.default === "string" ? row.default : options[0]!.value,
        options,
      });
    else if (row.type === "segment" && options.length)
      out.push({
        ...base,
        type: "select",
        defaultValue: String(typeof row.default === "number" ? row.default : 0),
        options: options.map((o, i) => ({ label: o.label, value: String(i) })),
      });
    else if (row.type === "multi-select" && options.length) {
      const on = texts(row.default);
      if (options.length <= MAX_CHOICES_AS_SWITCHES)
        for (const o of options)
          out.push({
            key: `${key}::${o.value}`,
            label: `${label}: ${o.label}`,
            type: "toggle",
            defaultValue: on.includes(o.value),
          });
    } else if (row.type === "editable-list")
      out.push({
        ...base,
        type: "text",
        defaultValue: texts(row.default).join(", "),
        description: base.description ?? "Separate entries with commas.",
      });
  }
  return out;
}

function firstLanguage(source: AidokuPackage): string {
  const all = source.info.languages;
  return all.includes("en") ? "en" : (all[0] ?? "en");
}

/** The stored values the module starts with: its own defaults, then what the person chose. */
export function aidokuSettings(
  source: AidokuPackage,
  chosen: Record<string, unknown> = {},
): Record<string, Setting> {
  const out: Record<string, Setting> = {};
  const own = (key: string) =>
    Object.prototype.hasOwnProperty.call(chosen, key) ? chosen[key] : undefined;
  const list = (s: string) =>
    s
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  for (const row of rows(source.settings)) {
    const key = row.key as string;
    const given = own(key);
    if (row.type === "switch")
      out[key] = {
        kind: "bool",
        value: given === undefined ? row.default === true : String(given) === "true",
      };
    else if (row.type === "multi-select") {
      const on = texts(row.default);
      const options = choices(row);
      const value = options
        .map((o) => o.value)
        .filter((v) => {
          const said = own(`${key}::${v}`);
          return said === undefined ? on.includes(v) : String(said) === "true";
        });
      if (value.length || Array.isArray(row.default)) out[key] = { kind: "list", value };
    } else if (row.type === "editable-list")
      out[key] = {
        kind: "list",
        value: given === undefined ? texts(row.default) : list(String(given)),
      };
    else if (row.type === "segment" || row.type === "stepper") {
      const n = Number(given ?? row.default ?? 0);
      out[key] = Number.isInteger(n) ? { kind: "int", value: n } : { kind: "float", value: n };
    } else if (row.type === "text" || row.type === "select" || row.type === "picker") {
      const value = given ?? row.default;
      if (typeof value === "string") out[key] = { kind: "text", value };
    }
  }
  const { languages, urls } = source.info;
  if (languages.length) {
    const picked = own("languages");
    const value =
      picked === EVERY.value
        ? languages
        : [
            typeof picked === "string" && languages.includes(picked)
              ? picked
              : firstLanguage(source),
          ];
    out.languages = { kind: "list", value };
  }
  if (urls.length) {
    const picked = own("url");
    out.url = { kind: "text", value: typeof picked === "string" && picked ? picked : urls[0]! };
  }
  return out;
}
