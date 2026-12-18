export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x6000)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x6000)));
  return btoa(parts.join(""));
}

export function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The bridge carries request bodies as text, so anything that isn't text can't be sent. */
export function asText(bytes: Uint8Array): string {
  const text = new TextDecoder().decode(bytes);
  const back = new TextEncoder().encode(text);
  if (back.length !== bytes.length || back.some((b, i) => b !== bytes[i]))
    throw new Error("This source sends data Harbor can't pass on");
  return text;
}
