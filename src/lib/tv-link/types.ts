/** One request from Harbor on an iPhone, as android-tv/java/HarborLink.kt passes it on. */
export type LinkRequest = {
  id: number;
  method: string;
  path: string;
  query: string;
  authorization: string;
  body: string;
};

export type LinkAnswer = { status: number; body: Record<string, unknown> };

export type LinkDevice = {
  id: string;
  name: string;
  tokenHash: string;
  pairedAt: number;
  /** The profile this phone was paired with; its choices never reach another one. */
  profile?: string;
  /** False when "Keep in sync" was switched off here. */
  sync?: boolean;
  syncedAt?: number;
  /** The phone's own key, shown while pairing. A phone without one can't exchange logins. */
  key?: string;
  /** True when this phone may be given the channel lists and keys kept here. */
  gives?: boolean;
  /** Logins were exchanged with this phone before. */
  met?: boolean;
};

export function answer(body: Record<string, unknown>, status = 200): LinkAnswer {
  return { status, body };
}

export function refuse(status: number, error: string, message?: string): LinkAnswer {
  return { status, body: message ? { error, message } : { error } };
}

/** Visible text of a sensible length, or null. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const visible = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  return visible ? visible.slice(0, max) : null;
}

export function cleanNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
