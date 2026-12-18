// The wire format Aidoku sources use between the module and the app ("postcard": varints, length
// prefixed text and lists, one byte option tags). Everything read here was written by a
// stranger's module, so every length is checked against what is actually left.

export class PostcardError extends Error {
  constructor(message: string) {
    super(`Bad answer from the source: ${message}`);
    this.name = "PostcardError";
  }
}

const MAX_ITEMS = 100_000;

export class Reader {
  private at = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get left(): number {
    return this.bytes.length - this.at;
  }

  byte(): number {
    if (this.at >= this.bytes.length) throw new PostcardError("it ends too early");
    return this.bytes[this.at++]!;
  }

  bool(): boolean {
    const b = this.byte();
    if (b > 1) throw new PostcardError("a yes or no value is neither");
    return b === 1;
  }

  private varint(bits: number): bigint {
    let out = 0n;
    for (let shift = 0; shift < bits; shift += 7) {
      const b = this.byte();
      out |= BigInt(b & 0x7f) << BigInt(shift);
      if (!(b & 0x80)) {
        if (out >> BigInt(bits)) throw new PostcardError("a number is too large");
        return out;
      }
    }
    throw new PostcardError("a number never ends");
  }

  u32(): number {
    return Number(this.varint(32));
  }

  i32(): number {
    const n = this.varint(32);
    return Number((n >> 1n) ^ -(n & 1n));
  }

  i64(): number {
    const n = this.varint(64);
    return Number((n >> 1n) ^ -(n & 1n));
  }

  f32(): number {
    const view = this.take(4);
    return new DataView(view.buffer, view.byteOffset, 4).getFloat32(0, true);
  }

  private take(length: number): Uint8Array {
    if (length > this.left) throw new PostcardError("a length runs past the end");
    const out = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return out;
  }

  text(): string {
    return new TextDecoder().decode(this.take(this.u32()));
  }

  /** An item takes at least one byte, so a count above what is left is a lie. */
  list<T>(item: (r: Reader) => T): T[] {
    const count = this.u32();
    if (count > this.left || count > MAX_ITEMS) throw new PostcardError("a list is too long");
    const out: T[] = [];
    for (let i = 0; i < count; i++) out.push(item(this));
    return out;
  }

  option<T>(item: (r: Reader) => T): T | undefined {
    return this.bool() ? item(this) : undefined;
  }

  texts = (): string[] => this.list((r) => r.text());

  map(): Record<string, string> {
    const out: Record<string, string> = Object.create(null);
    for (const [key, value] of this.list((r) => [r.text(), r.text()] as const)) out[key] = value;
    return out;
  }

  /** The bytes one value took up, for handing it back to the source unchanged. */
  span<T>(item: (r: Reader) => T): { value: T; raw: Uint8Array } {
    const start = this.at;
    const value = item(this);
    return { value, raw: this.bytes.slice(start, this.at) };
  }
}

export class Writer {
  private readonly out: number[] = [];

  byte(b: number): this {
    this.out.push(b & 0xff);
    return this;
  }

  bool(v: boolean): this {
    return this.byte(v ? 1 : 0);
  }

  private varint(n: bigint): this {
    while (n > 0x7fn) {
      this.out.push(Number(n & 0x7fn) | 0x80);
      n >>= 7n;
    }
    this.out.push(Number(n));
    return this;
  }

  u32(n: number): this {
    return this.varint(BigInt(Math.max(0, Math.trunc(n))));
  }

  i32(n: number): this {
    const v = BigInt(Math.trunc(n));
    return this.varint(v >= 0n ? v << 1n : (-v << 1n) - 1n);
  }

  f32(n: number): this {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setFloat32(0, n, true);
    return this.raw(b);
  }

  raw(bytes: Uint8Array): this {
    for (const b of bytes) this.out.push(b);
    return this;
  }

  text(s: string): this {
    const bytes = new TextEncoder().encode(s);
    return this.u32(bytes.length).raw(bytes);
  }

  list<T>(items: readonly T[], item: (w: Writer, v: T) => void): this {
    this.u32(items.length);
    for (const v of items) item(this, v);
    return this;
  }

  option<T>(v: T | null | undefined, item: (w: Writer, v: T) => void): this {
    if (v == null) return this.byte(0);
    this.byte(1);
    item(this, v);
    return this;
  }

  texts(items: readonly string[]): this {
    return this.list(items, (w, s) => w.text(s));
  }

  map(entries: Record<string, string>): this {
    return this.list(Object.entries(entries), (w, [k, v]) => w.text(k).text(v));
  }

  done(): Uint8Array {
    return Uint8Array.from(this.out);
  }
}
