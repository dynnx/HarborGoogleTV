import { STATUS_LABEL, type MangaListing } from "@/lib/manga/directory";

/** "★ 8.9 · Ongoing · 2019 · Action, Drama" */
export function bpMangaFacts(listing: MangaListing, t: (key: string) => string): string {
  const status = listing.status
    ? (STATUS_LABEL[listing.status.toUpperCase()] ?? listing.status)
    : null;
  return [
    listing.score ? `★ ${listing.score.toFixed(1)}` : null,
    status ? t(status) : null,
    listing.year ? String(listing.year) : null,
    listing.genres
      .slice(0, 3)
      .map((genre) => t(genre))
      .join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}
