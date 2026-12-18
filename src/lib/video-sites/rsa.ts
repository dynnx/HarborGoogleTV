import { sha512 } from "@noble/hashes/sha2";

// DigestInfo for SHA-512 (RFC 8017, section 9.2), which comes before the hash inside a signature.
const SHA512_INFO = [
  0x30, 0x51, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x03, 0x05,
  0x00, 0x04, 0x40,
];
const RSA_KEY = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
const MAX_BITS = 8192;

/** Reads one DER value of this kind, and says where the next one starts. */
function value(bytes: Uint8Array, at: number, tag: number): { body: Uint8Array; next: number } {
  if (bytes[at] !== tag) throw new Error("unexpected key");
  let length = bytes[at + 1];
  let start = at + 2;
  if (length & 0x80) {
    const size = length & 0x7f;
    if (size < 1 || size > 3) throw new Error("unexpected key");
    length = 0;
    for (let i = 0; i < size; i++) length = length * 256 + bytes[start++];
  }
  if (!(start + length <= bytes.length)) throw new Error("unexpected key");
  return { body: bytes.subarray(start, start + length), next: start + length };
}

const numberOf = (bytes: Uint8Array): bigint =>
  bytes.reduce((sum, byte) => (sum << 8n) | BigInt(byte), 0n);

function publicKey(spki: Uint8Array): { modulus: bigint; exponent: bigint } {
  const whole = value(spki, 0, 0x30).body;
  const kind = value(whole, 0, 0x30);
  if (kind.body.length !== RSA_KEY.length || !RSA_KEY.every((byte, i) => kind.body[i] === byte))
    throw new Error("not an RSA key");
  const bits = value(whole, kind.next, 0x03).body;
  if (bits[0] !== 0) throw new Error("unexpected key");
  const pair = value(bits, 1, 0x30).body;
  const modulus = value(pair, 0, 0x02);
  const exponent = value(pair, modulus.next, 0x02);
  return { modulus: numberOf(modulus.body), exponent: numberOf(exponent.body) };
}

function power(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  for (let left = exponent, square = base % modulus; left > 0n; left >>= 1n) {
    if (left & 1n) result = (result * square) % modulus;
    square = (square * square) % modulus;
  }
  return result;
}

/** RSASSA-PKCS1-v1_5 with SHA-512. The whole block must match, so nothing can hide in its padding. */
export function rsaSha512Valid(spki: Uint8Array, signature: Uint8Array, text: string): boolean {
  const { modulus, exponent } = publicKey(spki);
  const bits = modulus.toString(2).length;
  const size = Math.ceil(bits / 8);
  if (bits > MAX_BITS || exponent < 3n || exponent > 0xffffffffn || !(exponent & 1n)) return false;
  if (signature.length !== size) return false;
  const given = numberOf(signature);
  if (given >= modulus) return false;
  const tail = [...SHA512_INFO, ...sha512(new TextEncoder().encode(text))];
  const padding = size - tail.length - 3;
  if (padding < 8) return false;
  const expected = [0, 1, ...new Array<number>(padding).fill(0xff), 0, ...tail];
  return power(given, exponent, modulus) === numberOf(Uint8Array.from(expected));
}
