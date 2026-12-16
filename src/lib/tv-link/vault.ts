import { getSecret, setSecret } from "@/lib/secret-store";

// Channel lists and keys between a paired iPhone and this screen. The link itself is plain
// http on the home network, where the token can be overheard, so the token alone must not
// open anything: both sides also prove the key they showed each other while pairing.
// One-time keys on top make every exchange its own, so a recorded one can't be repeated.

const IDENTITY_KEY = "harbor.tvlink.identity.v1";
const INFO = "harbor-vault-1";
const LIFETIME_MS = 120_000;
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;

const utf8 = (text: string) => new TextEncoder().encode(text);

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

export function fromBase64(text: unknown, max: number): Uint8Array<ArrayBuffer> | null {
  if (typeof text !== "string" || text.length > max) return null;
  try {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** An uncompressed P-256 point, checked to be on the curve. */
export async function publicKey(text: unknown): Promise<CryptoKey | null> {
  const raw = fromBase64(text, 200);
  if (raw?.length !== 65) return null;
  try {
    return await crypto.subtle.importKey("raw", raw, CURVE, false, []);
  } catch {
    return null;
  }
}

export type VaultIdentity = { privateKey: CryptoKey; publicKey: string };

export async function freshIdentity(): Promise<VaultIdentity & { saved: string }> {
  const pair = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  return {
    privateKey: pair.privateKey,
    publicKey: toBase64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    saved: toBase64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey))),
  };
}

let identity: Promise<VaultIdentity> | null = null;

/** This device's own key. It stays in the secret store and never travels or goes into a backup. */
export function linkIdentity(): Promise<VaultIdentity> {
  identity ??= (async () => {
    try {
      const held = JSON.parse(getSecret(IDENTITY_KEY) ?? "null") as Record<string, string> | null;
      const raw = fromBase64(held?.private, 1000);
      if (raw && held?.public) {
        const key = await crypto.subtle.importKey("pkcs8", raw, CURVE, false, ["deriveBits"]);
        return { privateKey: key, publicKey: held.public };
      }
    } catch {
      /* a damaged key is replaced; phones pair again */
    }
    const made = await freshIdentity();
    setSecret(IDENTITY_KEY, JSON.stringify({ private: made.saved, public: made.publicKey }));
    return made;
  })();
  return identity;
}

async function shared(own: CryptoKey, theirs: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, own, 256),
  );
}

export type VaultSide = {
  once: CryptoKey;
  own: CryptoKey;
  theirOnce: CryptoKey;
  their: CryptoKey;
  token: string;
  /** One-time public keys, the phone's first. They are sealed along, so neither can be swapped. */
  phoneOnce: string;
  screenOnce: string;
};

/** The box both sides arrive at: what one seals only the other can open. */
export async function vaultBox(side: VaultSide) {
  const secret = new Uint8Array(64);
  secret.set(await shared(side.once, side.theirOnce));
  secret.set(await shared(side.own, side.their), 32);
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8(side.token), info: utf8(INFO) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const about = (way: string) => utf8(`${INFO}|${way}|${side.phoneOnce}|${side.screenOnce}`);
  return {
    seal: async (way: "request" | "answer", text: string) => {
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const box = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: nonce, additionalData: about(way) },
        key,
        utf8(text),
      );
      return { nonce: toBase64(nonce), box: toBase64(new Uint8Array(box)) };
    },
    open: async (way: "request" | "answer", sealed: { nonce?: unknown; box?: unknown }) => {
      const nonce = fromBase64(sealed.nonce, 40);
      const box = fromBase64(sealed.box, 700_000);
      if (nonce?.length !== 12 || !box) return null;
      try {
        const text = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: nonce, additionalData: about(way) },
          key,
          box,
        );
        return new TextDecoder().decode(text);
      } catch {
        return null;
      }
    },
  };
}

export type VaultBox = Awaited<ReturnType<typeof vaultBox>>;

/** The screen's half: a one-time key for each phone that asks, good for one request. */
export class LinkVault {
  private readonly offers = new Map<string, VaultIdentity & { until: number }>();
  private readonly own: () => Promise<VaultIdentity>;
  private readonly now: () => number;

  constructor(own: () => Promise<VaultIdentity> = linkIdentity, now: () => number = Date.now) {
    this.own = own;
    this.now = now;
  }

  async offer(device: string): Promise<string> {
    const made = await freshIdentity();
    this.offers.set(device, {
      privateKey: made.privateKey,
      publicKey: made.publicKey,
      until: this.now() + LIFETIME_MS,
    });
    return made.publicKey;
  }

  /** Opens what the phone sent, and gives back what to seal the answer with. */
  async take(
    device: string,
    phoneKey: string,
    token: string,
    body: Record<string, unknown>,
  ): Promise<{ text: string; box: VaultBox } | null> {
    const offer = this.offers.get(device);
    // Used up by the first try, whether or not it opens.
    this.offers.delete(device);
    if (!offer || offer.until <= this.now()) return null;
    const theirOnce = await publicKey(body.pub);
    const their = await publicKey(phoneKey);
    if (!theirOnce || !their) return null;
    const box = await vaultBox({
      once: offer.privateKey,
      own: (await this.own()).privateKey,
      theirOnce,
      their,
      token,
      phoneOnce: body.pub as string,
      screenOnce: offer.publicKey,
    });
    const text = await box.open("request", body);
    return text === null ? null : { text, box };
  }
}
