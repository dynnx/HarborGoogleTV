import { Inflate } from "fflate";
import { describePackage, moduleShape, packageProblem, type AidokuPackage } from "./package";
import { toBase64 } from "./runtime/bytes";

// An .aix file is a zip with a Payload folder. It comes from a stranger, so it is read by its own
// directory of contents, only the files Harbor uses are unpacked, and unpacking stops at a limit
// however small the archive claimed to be.

export const MAX_ARCHIVE = 12 * 1024 * 1024;
const MAX_WASM = 16 * 1024 * 1024;
const MAX_JSON = 4 * 1024 * 1024;
const MAX_FILES = 2_000;

const damaged = () => new Error("This file isn't an Aidoku source, or it is damaged");
const tooBig = () => new Error("This source unpacks to more than Harbor allows");

type Entry = { method: number; packed: number; size: number; at: number };

function contents(zip: Uint8Array): Map<string, Entry> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  const first = Math.max(0, zip.length - 22 - 65_535);
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < first) throw damaged();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count > MAX_FILES) throw tooBig();
  const files = new Map<string, Entry>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.length || view.getUint32(at, true) !== 0x02014b50) throw damaged();
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    if (view.getUint16(at + 8, true) & 1) throw damaged();
    files.set(name.replace(/^.*?Payload\//, ""), {
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

function unpack(zip: Uint8Array, file: Entry, limit: number): Uint8Array {
  if (file.size > limit) throw tooBig();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  if (file.at + 30 > zip.length || view.getUint32(file.at, true) !== 0x04034b50) throw damaged();
  const from =
    file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true);
  if (from + file.packed > zip.length) throw damaged();
  const packed = zip.subarray(from, from + file.packed);
  if (file.method === 0) return packed.slice(0, limit);
  if (file.method !== 8) throw damaged();
  const parts: Uint8Array[] = [];
  let total = 0;
  const inflate = new Inflate((part) => {
    total += part.length;
    if (total > limit) throw tooBig();
    parts.push(part);
  });
  // Small bites keep one push from growing far past the limit before it is noticed.
  for (let i = 0; i < packed.length; i += 4_096)
    inflate.push(packed.subarray(i, i + 4_096), i + 4_096 >= packed.length);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function openAix(zip: Uint8Array): { source: AidokuPackage; problem: string | null } {
  if (zip.length > MAX_ARCHIVE) throw tooBig();
  const files = contents(zip);
  const json = (name: string): unknown => {
    const file = files.get(name);
    if (!file) return undefined;
    const bytes = unpack(zip, file, MAX_JSON);
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw damaged();
    }
  };
  const manifest = json("source.json");
  const program = files.get("main.wasm");
  if (!manifest || !program) throw damaged();
  const wasm = unpack(zip, program, MAX_WASM);
  const shape = moduleShape(wasm);
  const source = describePackage(
    manifest,
    json("filters.json"),
    json("settings.json"),
    toBase64(wasm),
  );
  return { source, problem: packageProblem(source, shape) };
}
