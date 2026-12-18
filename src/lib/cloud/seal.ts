// What only the sync passphrase opens. The gist is secret, not private: whoever has its address
// can read it, so nothing in these files may be readable without the passphrase. The same in
// every Harbor (`CloudSeal` in CloudSync.swift on the iPhone and Apple TV), byte for byte:
// - the key: PBKDF2-HMAC-SHA256 of the passphrase (trimmed, NFC), `rounds` times, with a random
//   salt, 32 bytes;
// - a file: {"format":"harbor-sealed","v":1,"kdf":"pbkdf2-sha256","rounds":…,"salt":…,
//   "nonce":…,"box":…}, base64, `box` the AES-256-GCM ciphertext with its 16-byte tag after it,
//   and `harbor-sealed|1|<file name>` as additional data, so that one box can't pass for another;
// - `sealed-key.json` holds the salt everyone uses, and a box of `harbor-sealed-check` that tells
//   a right passphrase from a wrong one.
// Only the key is kept on a device, never the passphrase.
// Browsers keep WebCrypto from pages served over plain http, which is how Harbor Server is
// usually opened at home, so there the same sums run in @noble's audited code instead.

import { gcm } from "@noble/ciphers/aes";
import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha2";

export const SEAL_CHECK_FILE = "sealed-key.json";
export const sealedFileName = (id: string): string => `sealed.${id}.json`;
export const STANDARD_ROUNDS = 600_000;
export const SHORTEST_PASSPHRASE = 8;

const CHECK = "harbor-sealed-check";
const encoder = new TextEncoder();

export type Envelope = { salt: Uint8Array; rounds: number; nonce: Uint8Array; box: Uint8Array };

/** False only without a source of random numbers, which every browser has. */
export function canSeal(): boolean {
  return typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function";
}

/** WebCrypto, where the page may use it: faster than the same sums in JavaScript. */
const native = (): boolean =>
  typeof crypto !== "undefined" && typeof crypto.subtle?.deriveBits === "function";

// What Swift's `.whitespacesAndNewlines` trims, which is not quite what String.trim does.
const EDGES = /^[\t\n\v\f\r\u0085\u2028\u2029\p{Zs}]+|[\t\n\v\f\r\u0085\u2028\u2029\p{Zs}]+$/gu;

export function normalizePassphrase(passphrase: string): string {
  return passphrase.replace(EDGES, "").normalize("NFC");
}

/** Characters as a person counts them, like Swift's String.count. */
export function passphraseLength(passphrase: string): number {
  const words = normalizePassphrase(passphrase);
  if (typeof Intl !== "undefined" && "Segmenter" in Intl)
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(words)].length;
  return [...words].length;
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function fromBase64(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4)
    return null;
  try {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const same = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

export function readEnvelope(text: string): Envelope | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (v.format !== "harbor-sealed" || v.v !== 1 || v.kdf !== "pbkdf2-sha256") return null;
  const rounds = v.rounds;
  if (typeof rounds !== "number" || !Number.isInteger(rounds)) return null;
  if (rounds < 100_000 || rounds > 10_000_000) return null;
  const salt = fromBase64(v.salt);
  const nonce = fromBase64(v.nonce);
  const box = fromBase64(v.box);
  if (!salt || salt.length < 16 || salt.length > 64) return null;
  if (!nonce || nonce.length !== 12 || !box || box.length < 16) return null;
  return { salt, rounds, nonce, box };
}

export function newSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(16));
}

const about = (name: string): Uint8Array => encoder.encode(`harbor-sealed|1|${name}`);

/** Null where WebCrypto is kept away; the raw key is used with @noble then. */
async function aesKey(raw: Uint8Array): Promise<CryptoKey | null> {
  if (!native()) return null;
  return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function stretch(words: Uint8Array, salt: Uint8Array, rounds: number): Promise<Uint8Array> {
  if (!native()) return pbkdf2Async(sha256, words, salt, { c: rounds, dkLen: 32, asyncTick: 20 });
  const base = await crypto.subtle.importKey("raw", words as BufferSource, "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: rounds },
    base,
    256,
  );
  return new Uint8Array(bits);
}

export class CloudSeal {
  readonly salt: Uint8Array;
  readonly rounds: number;
  private readonly raw: Uint8Array;
  private readonly key: CryptoKey | null;

  private constructor(salt: Uint8Array, rounds: number, raw: Uint8Array, key: CryptoKey | null) {
    this.salt = salt;
    this.rounds = rounds;
    this.raw = raw;
    this.key = key;
  }

  /** Slow on purpose. Null for an empty passphrase. */
  static async derive(
    passphrase: string,
    salt: Uint8Array,
    rounds: number,
  ): Promise<CloudSeal | null> {
    const words = encoder.encode(normalizePassphrase(passphrase));
    if (words.length === 0) return null;
    const raw = await stretch(words, salt, rounds);
    return new CloudSeal(salt, rounds, raw, await aesKey(raw));
  }

  /** What this device keeps: the same {salt, rounds, key} the iPhone keeps in its Keychain. */
  kept(): string {
    return JSON.stringify({
      salt: toBase64(this.salt),
      rounds: this.rounds,
      key: toBase64(this.raw),
    });
  }

  static async fromKept(text: string | null): Promise<CloudSeal | null> {
    if (!text || !canSeal()) return null;
    try {
      const v = JSON.parse(text) as Record<string, unknown>;
      const salt = fromBase64(v.salt);
      const raw = fromBase64(v.key);
      const rounds = v.rounds;
      if (!salt || !raw || raw.length !== 32 || typeof rounds !== "number") return null;
      return new CloudSeal(salt, rounds, raw, await aesKey(raw));
    } catch {
      return null;
    }
  }

  /** Whether a box was made with this key's salt and rounds at all. */
  madeLike(envelope: Envelope): boolean {
    return envelope.rounds === this.rounds && same(envelope.salt, this.salt);
  }

  async seal(plain: Uint8Array | string, name: string): Promise<string> {
    const bytes = typeof plain === "string" ? encoder.encode(plain) : plain;
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    // Both give the ciphertext with the 16-byte tag after it.
    const box = this.key
      ? await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nonce, additionalData: about(name), tagLength: 128 },
          this.key,
          bytes as BufferSource,
        )
      : gcm(this.raw, nonce, about(name)).encrypt(bytes);
    return `${JSON.stringify({
      format: "harbor-sealed",
      v: 1,
      kdf: "pbkdf2-sha256",
      rounds: this.rounds,
      salt: toBase64(this.salt),
      nonce: toBase64(nonce),
      box: toBase64(new Uint8Array(box)),
    })}\n`;
  }

  /** Null for a box this key can't open, whatever the reason. */
  async open(text: string, name: string): Promise<Uint8Array | null> {
    const envelope = readEnvelope(text);
    if (!envelope || !this.madeLike(envelope)) return null;
    try {
      if (!this.key) return gcm(this.raw, envelope.nonce, about(name)).decrypt(envelope.box);
      const plain = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: envelope.nonce as BufferSource,
          additionalData: about(name),
          tagLength: 128,
        },
        this.key,
        envelope.box as BufferSource,
      );
      return new Uint8Array(plain);
    } catch {
      return null;
    }
  }

  checkText(): Promise<string> {
    return this.seal(CHECK, SEAL_CHECK_FILE);
  }

  async opensCheck(text: string): Promise<boolean> {
    const plain = await this.open(text, SEAL_CHECK_FILE);
    return plain !== null && new TextDecoder().decode(plain) === CHECK;
  }
}
