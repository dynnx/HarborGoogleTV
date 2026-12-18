// A source may cut a page image into tiles and put them back in order. It works on numbers and
// rectangles only, so the sandbox never decodes a picture: it reads the size from the file's
// header, writes down each copy, and the reader paints the result (see ../paint.ts).

export type Picture = { bytes?: Uint8Array; width: number; height: number; canvas?: Canvas };

export type DrawStep = {
  /** 0 is the page itself; higher numbers are other pictures the source brought along. */
  image: number;
  from: [number, number, number, number];
  to: [number, number, number, number];
  turn?: [number, number, number, number, number];
};

export type Canvas = {
  width: number;
  height: number;
  turn?: DrawStep["turn"];
  steps: {
    picture: Picture;
    from: DrawStep["from"];
    to: DrawStep["to"];
    turn?: DrawStep["turn"];
  }[];
};

const u16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u32 = (b: Uint8Array, at: number) => u16(b, at) * 65_536 + u16(b, at + 2);
const le16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const tag = (b: Uint8Array, at: number, s: string) =>
  [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  if (b[0] === 0x89 && tag(b, 1, "PNG")) return { width: u32(b, 16), height: u32(b, 20) };
  if (tag(b, 0, "GIF8")) return { width: le16(b, 6), height: le16(b, 8) };
  if (tag(b, 0, "RIFF") && tag(b, 8, "WEBP")) {
    if (tag(b, 12, "VP8X"))
      return {
        width: 1 + b[24]! + (b[25]! << 8) + (b[26]! << 16),
        height: 1 + b[27]! + (b[28]! << 8) + (b[29]! << 16),
      };
    if (tag(b, 12, "VP8L"))
      return {
        width: 1 + (le16(b, 21) & 0x3fff),
        height: 1 + ((b[22]! >> 6) | (b[23]! << 2) | ((b[24]! & 0xf) << 10)),
      };
    return { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let at = 2; at + 9 < b.length;) {
      if (b[at] !== 0xff) return null;
      const mark = b[at + 1]!;
      if (mark === 0xff) at++;
      else if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd8)) at += 2;
      else if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc)
        return { width: u16(b, at + 7), height: u16(b, at + 5) };
      else at += 2 + u16(b, at + 2);
    }
    return null;
  }
  if (tag(b, 4, "ftyp")) {
    const end = Math.min(b.length - 16, 4_096);
    for (let at = 8; at < end; at++)
      if (tag(b, at, "ispe")) return { width: u32(b, at + 8), height: u32(b, at + 12) };
  }
  return null;
}
