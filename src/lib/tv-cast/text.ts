/** The little XML that DLNA TVs and Rokus speak. */
export function xmlTag(xml: string, name: string): string | null {
  const open = xml.indexOf(`<${name}>`);
  if (open < 0) return null;
  const from = open + name.length + 2;
  const close = xml.indexOf(`</${name}>`, from);
  return close < 0 ? null : unescapeXml(xml.slice(from, close).trim());
}

export function xmlAttribute(xml: string, tag: string, name: string): string | null {
  const open = xml.indexOf(`<${tag} `);
  if (open < 0) return null;
  const head = xml.slice(open, xml.indexOf(">", open));
  return new RegExp(`\\s${name}="([^"]*)"`).exec(head)?.[1] ?? null;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** 01:02:03, as UPnP writes a moment. */
export function upnpClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

/** 1:02:03 or 2:03, to read. */
export function clock(seconds: number): string {
  const [hours, minutes, rest] = upnpClock(seconds).split(":");
  const under = `${Number(hours) > 0 ? minutes : Number(minutes)}:${rest}`;
  return Number(hours) > 0 ? `${Number(hours)}:${under}` : under;
}

/** Null for NOT_IMPLEMENTED and anything else that is no time. */
export function readUpnpClock(text: string | null): number | null {
  const parts = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)/.exec(text ?? "");
  return parts ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : null;
}
