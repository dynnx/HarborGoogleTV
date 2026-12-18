const authByBase = new Map<string, string>();
const basesBySourceId = new Map<string, Set<string>>();
const knownBases = new Set<string>();

function clean(base: string): string {
  return base.replace(/\/+$/, "");
}

export function registerSuwayomiAuth(base: string, authHeader?: string): void {
  const key = clean(base);
  if (!key) return;
  knownBases.add(key);
  if (authHeader) authByBase.set(key, authHeader);
}

export function clearSuwayomiAuth(base: string): void {
  authByBase.delete(clean(base));
}

export function registerSuwayomiSourceBase(sourceId: string, base: string): void {
  const key = clean(base);
  if (!sourceId || !key) return;
  const bases = basesBySourceId.get(sourceId) ?? new Set<string>();
  bases.add(key);
  basesBySourceId.set(sourceId, bases);
}

export function suwayomiBaseForSource(sourceId: string): string | undefined {
  const bases = basesBySourceId.get(sourceId);
  return bases?.size === 1 ? [...bases][0] : undefined;
}

export function soleSuwayomiBase(): string | undefined {
  return knownBases.size === 1 ? [...knownBases][0] : undefined;
}

/** How a picture on one of the person's own servers is asked for, read when it is needed. */
export type ServerImageAccess = {
  headers: Record<string, string>;
  query?: Record<string, string>;
  /** Puts back a key that is part of the address and was taken out before saving it. */
  address?: (url: string) => string;
};

const imageAccessByBase = new Map<string, { read: () => ServerImageAccess; revision: number }>();
let imageRevision = 0;

export function registerServerImages(base: string, read: () => ServerImageAccess): void {
  const key = clean(base);
  if (key) imageAccessByBase.set(key, { read, revision: ++imageRevision });
}

export function clearServerImages(base: string): void {
  imageAccessByBase.delete(clean(base));
}

function serverImagesFor(url: string) {
  if (!url || imageAccessByBase.size === 0) return undefined;
  let best: { read: () => ServerImageAccess; revision: number } | undefined;
  let bestLength = -1;
  for (const [base, access] of imageAccessByBase) {
    if ((url.startsWith(base + "/") || url === base) && base.length > bestLength) {
      best = access;
      bestLength = base.length;
    }
  }
  return best;
}

/** The address and headers to really send. Anything secret is added here and kept nowhere. */
export function serverImageRequest(url: string): { url: string; headers: Record<string, string> } {
  const access = serverImagesFor(url)?.read();
  if (!access) {
    const authorization = suwayomiAuthFor(url);
    return { url, headers: authorization ? { authorization } : {} };
  }
  const address = access.address?.(url) ?? url;
  if (!access.query) return { url: address, headers: access.headers };
  const signed = new URL(address);
  for (const [name, value] of Object.entries(access.query)) signed.searchParams.set(name, value);
  return { url: signed.href, headers: access.headers };
}

export function suwayomiAuthFor(url: string): string | undefined {
  const own = serverImagesFor(url);
  if (own) return `own-server-${own.revision}`;
  if (!url || authByBase.size === 0) return undefined;
  let best: string | undefined;
  let bestLen = -1;
  for (const [base, header] of authByBase) {
    if ((url.startsWith(base + "/") || url === base) && base.length > bestLen) {
      best = header;
      bestLen = base.length;
    }
  }
  return best;
}

export function isSuwayomiServerUrl(url: string): boolean {
  if (serverImagesFor(url)) return true;
  if (!url || knownBases.size === 0) return false;
  for (const base of knownBases) {
    if (url.startsWith(base + "/") || url === base) return true;
  }
  return false;
}
