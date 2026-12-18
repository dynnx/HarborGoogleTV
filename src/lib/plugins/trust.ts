import { confirmDialog } from "@/lib/dialog";
import { normalizeRepoUrl } from "@/lib/streams/plugins/manifest";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The address each link really leads to. Links that can't be read are left for the error text. */
export function addressesToTrust(links: string[]): string[] {
  const out = new Set<string>();
  for (const link of links) {
    try {
      out.add(normalizeRepoUrl(link));
    } catch {
      /* refused by the step that adds it */
    }
  }
  return [...out];
}

/** Asked once, before anything from a stranger's address is read. */
export async function confirmStranger(t: T, addresses: string[]): Promise<boolean> {
  if (!addresses.length) return true;
  return confirmDialog(
    t(
      "Add from this address?\n\n{addresses}\n\nHarbor did not make it and has not checked it. Only go on if you trust the people behind it.",
      { addresses: addresses.join("\n") },
    ),
  );
}
