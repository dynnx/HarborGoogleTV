// Builds small Aidoku modules by hand, so no stranger's file has to be kept in the repository.

const leb = (n: number): number[] => {
  const out: number[] = [];
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(b & 0x40)) || (n === -1 && b & 0x40)) return [...out, b];
    out.push(b | 0x80);
  }
};
const uleb = (n: number): number[] => (n < 128 ? [n] : [(n & 0x7f) | 0x80, ...uleb(n >>> 7)]);
const vec = (items: number[][]) => [...uleb(items.length), ...items.flat()];
const sized = (bytes: number[]) => [...uleb(bytes.length), ...bytes];
const text = (s: string) => sized([...new TextEncoder().encode(s)]);
const section = (id: number, body: number[]) => [id, ...sized(body)];

const I32 = 0x7f;
const set = (n: number) => [0x21, n];
const get = (n: number) => [0x20, n];
const num = (n: number) => [0x41, ...leb(n)];
const call = (n: number) => [0x10, ...uleb(n)];
const DROP = [0x1a];

/** Never comes back. */
export const FOREVER = [0x03, 0x40, 0x0c, 0x00, 0x0b, ...num(0)];
/** Reads far outside the module's memory: hands back a pointer past the end. */
export const OUTSIDE = num(0x7ffffff0);

const IMPORTS: [string, string, number][] = [
  ["net", "init", 1],
  ["net", "set_url", 3],
  ["net", "send", 1],
  ["net", "data_len", 1],
  ["net", "read_data", 3],
];

/**
 * A source whose three calls each fetch one address and answer with the bytes found there, so a
 * test decides from its fake website what the module "says". `bodies` replaces a call's code.
 */
export function aidokuModule(
  bodies: Partial<Record<"search" | "update" | "pages", number[]>> = {},
  extraImport?: [string, string],
): Uint8Array {
  const urls = ["search", "update", "pages"].map((p) => `https://comic.test/${p}`);
  const imports = [...IMPORTS, ...(extraImport ? [[...extraImport, 1] as const] : [])];
  const fetchAndAnswer = (at: number, length: number, r: number, n: number) => [
    ...num(0),
    ...call(0),
    ...set(r),
    ...get(r),
    ...num(at),
    ...num(length),
    ...call(1),
    ...DROP,
    ...get(r),
    ...call(2),
    ...DROP,
    ...get(r),
    ...call(3),
    ...set(n),
    // A refused or missing answer is an error code. It goes back as it is.
    ...get(n),
    ...num(0),
    0x48,
    0x04,
    0x40,
    ...get(n),
    0x0f,
    0x0b,
    ...get(r),
    ...num(4104),
    ...get(n),
    ...call(4),
    ...DROP,
    ...num(4096),
    ...get(n),
    ...num(8),
    0x6a,
    0x36,
    0x02,
    0x00,
    ...num(4096),
  ];
  const offsets = urls.map((_, i) => 16 + i * 64);
  const exported = ["get_search_manga_list", "get_manga_update", "get_page_list"];
  const params = [3, 3, 2];
  const code = (["search", "update", "pages"] as const).map((name, i) => {
    const body =
      bodies[name] ?? fetchAndAnswer(offsets[i]!, urls[i]!.length, params[i]!, params[i]! + 1);
    return sized([1, 2, I32, ...body, 0x0b]);
  });
  const type = (n: number) => [0x60, ...vec(Array.from({ length: n }, () => [I32])), 1, I32];
  return Uint8Array.from([
    0,
    0x61,
    0x73,
    0x6d,
    1,
    0,
    0,
    0,
    ...section(1, vec([1, 2, 3].map(type))),
    ...section(2, vec(imports.map(([m, n, p]) => [...text(m), ...text(n), 0, p - 1]))),
    ...section(3, vec(params.map((p) => [p - 1]))),
    ...section(5, [1, 0, 17]),
    ...section(
      7,
      vec([
        [...text("memory"), 2, 0],
        ...exported.map((name, i) => [...text(name), 0, ...uleb(imports.length + i)]),
      ]),
    ),
    ...section(10, vec(code)),
    ...section(11, vec(urls.map((u, i) => [0, ...num(offsets[i]!), 0x0b, ...text(u)]))),
  ]);
}

export const SOURCE_JSON = {
  info: {
    id: "en.comics",
    name: "Comics",
    version: 3,
    url: "https://comic.test",
    languages: ["en", "fr"],
    contentRating: 0,
  },
  listings: [],
  config: {},
};
