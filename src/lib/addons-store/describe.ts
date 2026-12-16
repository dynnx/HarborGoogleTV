import type { Addon } from "@/lib/addons";

const LONGEST = 160;

/** One plain line about an add-on: its own first sentence, or what it provides. */
export function addonDescriptionText(manifest: Addon["manifest"] | null | undefined): string {
  const plain = (manifest?.description ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain) return plain.length > LONGEST ? `${plain.slice(0, LONGEST - 1).trimEnd()}…` : plain;
  return (manifest?.resources ?? [])
    .map((resource) => (typeof resource === "string" ? resource : resource.name))
    .join(" · ");
}
