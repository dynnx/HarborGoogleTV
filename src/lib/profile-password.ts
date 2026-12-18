import { getSecret, setSecret } from "./secret-store";

const SALT = "harbor-profile-v1";

export async function hashProfilePassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(`${SALT}|${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

export async function verifyProfilePassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  const candidate = await hashProfilePassword(password);
  return candidate === hash;
}

const PIN_PREFIX = "harbor.pin.v1.";

/**
 * The PIN as it was typed, kept in the secret store so that it can go sealed to this person's
 * other devices. Only the hash decides whether a PIN is right.
 */
export function rememberProfilePin(profileId: string, pin: string | null): void {
  setSecret(PIN_PREFIX + profileId, pin);
}

export function rememberedProfilePin(profileId: string): string | null {
  return getSecret(PIN_PREFIX + profileId);
}
