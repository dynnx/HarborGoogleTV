import { object, text } from "../shared/text";

/** One unpacked .aix, as Harbor keeps it: the module and the files that describe it. */
export type AidokuPackage = {
  info: {
    id: string;
    name: string;
    version: number;
    url: string;
    urls: string[];
    languages: string[];
    contentRating: number;
  };
  listings: { id: string; name: string; kind: number }[];
  config: Record<string, unknown>;
  filters: (Record<string, unknown> & { id: string; type: string })[];
  settings: unknown;
  /** main.wasm, base64. */
  wasm: string;
};

const REQUIRED = ["get_search_manga_list", "get_manga_update", "get_page_list"];

export type ModuleShape = { imports: string[]; exports: string[] };

/** Reads the names a module takes and offers, without compiling it. */
export function moduleShape(bytes: Uint8Array): ModuleShape {
  if (bytes[0] !== 0 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d)
    throw new Error("The source has no program in it");
  let at = 8;
  const byte = () => {
    if (at >= bytes.length) throw new Error("The source's program is damaged");
    return bytes[at++]!;
  };
  const number = () => {
    let out = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = byte();
      out += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) return out;
    }
    throw new Error("The source's program is damaged");
  };
  const name = () => {
    const length = number();
    if (at + length > bytes.length) throw new Error("The source's program is damaged");
    const out = new TextDecoder().decode(bytes.subarray(at, at + length));
    at += length;
    return out;
  };
  const limits = () => {
    const flags = byte();
    number();
    if (flags & 1) number();
  };
  const imports: string[] = [];
  const exports: string[] = [];
  while (at < bytes.length) {
    const id = byte();
    const length = number();
    const end = at + length;
    if (end > bytes.length) throw new Error("The source's program is damaged");
    if (id === 2)
      for (let n = number(); n > 0; n--) {
        const full = `${name()}.${name()}`;
        const kind = byte();
        if (kind === 0) number();
        else if (kind === 1) {
          byte();
          limits();
        } else if (kind === 2) limits();
        else if (kind === 3) {
          byte();
          byte();
        } else throw new Error("The source's program is damaged");
        imports.push(full);
      }
    else if (id === 7)
      for (let n = number(); n > 0; n--) {
        exports.push(name());
        byte();
        number();
      }
    at = end;
  }
  return { imports, exports };
}

/** A plain sentence when Harbor can't run this source, or null. */
export function packageProblem(source: AidokuPackage, shape: ModuleShape): string | null {
  const { name } = source.info;
  if (REQUIRED.some((e) => !shape.exports.includes(e)))
    return `${name} is made for an older version of Aidoku and can't run here.`;
  if (shape.imports.some((i) => i.startsWith("js.webview")))
    return `${name} needs a hidden web browser to read its site, which Harbor doesn't give to add-ons.`;
  if (source.config.requiresAuth === true)
    return `${name} only works after signing in to its site, which Harbor can't do yet.`;
  const drawing = ["canvas.fill", "canvas.stroke", "canvas.draw_text"];
  if (shape.imports.some((i) => drawing.includes(i)))
    return `${name} draws its own pages, which Harbor can't do yet.`;
  return null;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s !== "") : [];

export function describePackage(
  manifest: unknown,
  filters: unknown,
  settings: unknown,
  wasm: string,
): AidokuPackage {
  const root = object(manifest);
  const info = object(root?.info);
  const id = text(info?.id, 200);
  const name = text(info?.name, 200);
  if (!info || !id || !name) throw new Error("The source doesn't say what it is");
  const urls = [...new Set([...strings(info.urls), ...strings([info.url])])].filter((u) =>
    /^https?:\/\//i.test(u),
  );
  const languages = strings(info.languages);
  return {
    info: {
      id,
      name,
      version: Number(info.version) || 0,
      url: urls[0] ?? "",
      urls,
      languages: languages.length ? languages : strings([info.lang]),
      contentRating: Number(info.contentRating ?? info.nsfw) || 0,
    },
    listings: (Array.isArray(root!.listings) ? root!.listings : []).flatMap((l) => {
      const row: Record<string, unknown> | null = typeof l === "string" ? { id: l } : object(l);
      const listingId = text(row?.id, 200) ?? text(row?.name, 200);
      if (!row || !listingId) return [];
      return [
        { id: listingId, name: text(row.name, 200) ?? listingId, kind: Number(row.kind) || 0 },
      ];
    }),
    config: object(root!.config) ?? {},
    // A filter without an id goes by its title, and without that by its type.
    filters: (Array.isArray(filters) ? filters : []).flatMap((f) => {
      const row = object(f);
      const type = text(row?.type, 40);
      return row && type ? [{ ...row, type, id: text(row.id) ?? text(row.title) ?? type }] : [];
    }),
    settings: settings ?? [],
    wasm,
  };
}
