import {
  cleanLink,
  compareConfigs,
  missingPackages,
  parseListing,
  runsFetchedCode,
  type GrayjayConfig,
  type GrayjayEntry,
} from "@/lib/addon-formats/grayjay/config";
import { bytesOf, siteHttp, type SiteFetch } from "./http";
import { checkSignature, type SignatureResult } from "./signature";
import type { InstalledSite } from "./store";

export { cleanLink };

/** Everything the person is shown before they say yes. Nothing has run or been saved yet. */
export type SiteOffer = {
  configUrl: string;
  config: GrayjayConfig;
  script: string;
  signature: SignatureResult;
  /** The script can fetch code from the site and run it, still inside Harbor's sandbox. */
  runsFetchedCode: boolean;
  replaces: InstalledSite | null;
  /** Addresses this version may contact that the installed one may not. */
  newAddresses: string[];
};
export type LinkAnswer =
  | { kind: "offer"; offer: SiteOffer }
  | { kind: "list"; address: string; entries: GrayjayEntry[] };

export type InstallProblem =
  | "bad-link"
  | "no-answer"
  | "not-a-config"
  | "bad-signature"
  | "missing-package"
  | "other-author";

export class InstallError extends Error {
  readonly problem: InstallProblem;
  readonly detail: string;
  constructor(problem: InstallProblem, detail = "") {
    super(problem);
    this.name = "InstallError";
    this.problem = problem;
    this.detail = detail;
  }
}

async function download(url: string, fetchOnce: SiteFetch): Promise<string> {
  let answer;
  try {
    answer = await siteHttp(["everywhere"], fetchOnce)(url, { responseType: "base64" });
  } catch {
    throw new InstallError("no-answer");
  }
  if (!answer.ok) throw new InstallError("no-answer", String(answer.status));
  // The signature covers the exact text, so a byte order mark has to stay.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytesOf(answer.body));
}

/** Reads what a link leads to. `installed` is compared against, never changed. */
export async function readLink(
  link: string,
  installed: readonly InstalledSite[],
  fetchOnce: SiteFetch,
): Promise<LinkAnswer> {
  const address = cleanLink(link);
  if (!address) throw new InstallError("bad-link");
  let listing;
  try {
    listing = parseListing(await download(address, fetchOnce), address);
  } catch (error) {
    if (error instanceof InstallError) throw error;
    throw new InstallError("not-a-config");
  }
  if (listing.kind === "list") return { kind: "list", address, entries: listing.entries };
  const { config } = listing;
  const missing = missingPackages(config);
  if (missing.length) throw new InstallError("missing-package", missing.join(", "));
  const replaces = installed.find((site) => site.id === config.id) ?? null;
  const change = replaces && compareConfigs(replaces, { config, configUrl: address });
  if (replaces && !change?.sameAuthor)
    throw new InstallError("other-author", replaces.config.name);
  const script = await download(config.scriptUrl, fetchOnce);
  const signature = await checkSignature(script, config.signature, config.publicKey);
  if (signature === "invalid") throw new InstallError("bad-signature");
  return {
    kind: "offer",
    offer: {
      configUrl: address,
      config,
      script,
      signature,
      runsFetchedCode: runsFetchedCode(config, script),
      replaces,
      newAddresses: change ? change.newAddresses : config.allowUrls,
    },
  };
}

/** The offer as it is kept once accepted. Settings and the place in the list survive an update. */
export function siteFromOffer(offer: SiteOffer, now: number): InstalledSite {
  return {
    id: offer.config.id,
    configUrl: offer.configUrl,
    config: offer.config,
    script: offer.script,
    signature: offer.signature,
    settings: offer.replaces?.settings ?? {},
    addedAt: offer.replaces?.addedAt ?? now,
    checkedAt: now,
    newVersion: null,
  };
}

/** The version its config lists now, or null when the link gave no usable answer. */
export async function listedVersion(
  site: InstalledSite,
  fetchOnce: SiteFetch,
): Promise<number | null> {
  try {
    const listing = parseListing(await download(site.configUrl, fetchOnce), site.configUrl);
    return listing.kind === "config" && listing.config.id === site.id
      ? listing.config.version
      : null;
  } catch {
    return null;
  }
}
