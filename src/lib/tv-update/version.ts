// Version rules shared by every Harbor app (.agent-worktrees/update-channels/SPEC.md):
// public releases are tagged vX.Y.Z, beta pre-releases vX.Y.Z-beta.N, anything else is ignored.

export type UpdateChannel = "public" | "beta";

export type Version = { major: number; minor: number; patch: number; beta: number | null };

const VERSION_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-beta\.(\d{1,4}))?$/;

/** Reads "1.3.0" or "1.3.0-beta.2"; a leading "v" only where `tag` says it must be there. */
export function parseVersion(text: string, tag = false): Version | null {
  const raw = text.trim();
  if (tag && !raw.startsWith("v")) return null;
  const m = VERSION_RE.exec(tag ? raw.slice(1) : raw);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    beta: m[4] === undefined ? null : Number(m[4]),
  };
}

/** 1.3.0-beta.1 < 1.3.0-beta.2 < 1.3.0 < 1.3.1-beta.1 */
export function compareVersions(a: Version, b: Version): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.beta === b.beta) return 0;
  if (a.beta === null) return 1;
  if (b.beta === null) return -1;
  return a.beta - b.beta;
}

export function formatVersion(v: Version): string {
  return `${v.major}.${v.minor}.${v.patch}${v.beta === null ? "" : `-beta.${v.beta}`}`;
}

export type ReleaseAsset = { name: string; size: number; digest: string | null; url: string };

export type Release = {
  tag: string;
  version: Version;
  prerelease: boolean;
  notes: string;
  page: string;
  assets: ReleaseAsset[];
};

/** Releases up to 1.3.2 have only these files. */
const OLD_ASSET_NAMES: Record<string, string> = {
  "Pier-GoogleTV.apk": "HarborGoogleTV.apk",
  "Pier-GoogleTV-64bit.apk": "HarborGoogleTV-64bit.apk",
};

/** The file called `name`, or the same build under its 1.3.2 name; never the other chip's file. */
export function pickAsset(
  assets: readonly ReleaseAsset[],
  name: string | null,
): ReleaseAsset | null {
  if (!name) return null;
  const old = OLD_ASSET_NAMES[name];
  return assets.find((a) => a.name === name) ?? assets.find((a) => a.name === old) ?? null;
}

type RawRelease = {
  tag_name?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  body?: unknown;
  html_url?: unknown;
  assets?: unknown;
};

function asText(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * GitHub's release list, cut down to Harbor releases. A beta tag must be a
 * pre-release and a public tag must not be, so a mislabelled release reaches nobody.
 */
export function parseReleases(raw: unknown): Release[] {
  if (!Array.isArray(raw)) return [];
  const out: Release[] = [];
  for (const item of raw as RawRelease[]) {
    if (!item || typeof item !== "object" || item.draft === true) continue;
    const tag = asText(item.tag_name);
    const version = parseVersion(tag, true);
    if (!version) continue;
    const prerelease = item.prerelease === true;
    if (prerelease !== (version.beta !== null)) continue;
    const assets: ReleaseAsset[] = [];
    if (Array.isArray(item.assets)) {
      for (const a of item.assets as Record<string, unknown>[]) {
        if (!a || typeof a !== "object") continue;
        const name = asText(a.name);
        if (!name) continue;
        assets.push({
          name,
          size: typeof a.size === "number" ? a.size : 0,
          digest: asText(a.digest) || null,
          url: asText(a.browser_download_url),
        });
      }
    }
    out.push({
      tag,
      version,
      prerelease,
      notes: asText(item.body),
      page: asText(item.html_url),
      assets,
    });
  }
  return out;
}

/**
 * The release this device should move to, or null. Public sees only public
 * releases; beta sees whichever of beta and public is newest. A version the user
 * put off with "Later" stays hidden until something newer than it appears.
 */
export function pickUpdate(
  releases: readonly Release[],
  channel: UpdateChannel,
  current: string,
  dismissed: string | null = null,
): Release | null {
  const installed = parseVersion(current);
  if (!installed) return null;
  const skip = dismissed ? parseVersion(dismissed) : null;
  let best: Release | null = null;
  for (const r of releases) {
    if (channel === "public" && r.version.beta !== null) continue;
    if (compareVersions(r.version, installed) <= 0) continue;
    if (skip && compareVersions(r.version, skip) <= 0) continue;
    if (!best || compareVersions(r.version, best.version) > 0) best = r;
  }
  return best;
}

export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** Launch checks run at most once per [CHECK_EVERY_MS]; a clock set backwards checks again. */
export function autoCheckDue(now: number, lastCheck: number): boolean {
  return lastCheck <= 0 || now < lastCheck || now - lastCheck >= CHECK_EVERY_MS;
}
