import { fetchListing, type MangaListing } from "./directory";
import type { MangaChapter, MangaSummary } from "./model";
import { linkListing, linkedIds } from "./reading-links";
import { checkSource, splitRouted } from "./source-match";
import { aggregateSubProviders, ensureMangaSources } from "./sources";

// A title of the catalogue, opened before any source is known to have it.
// Followed titles that no source carries are kept under the same id.
const PREFIX = "al::";
const CAP = 200;
const held = new Map<string, MangaListing>();

export type SourceAnswer = "found" | "missing" | "failed";

export const isCatalogueId = (id: string): boolean => /^al::\d+$/.test(id);

/** The id a listing opens under, remembering the listing so its page shows at once. */
export function listingId(listing: MangaListing): string {
  if (listing.id <= 0) return listing.key.slice(2);
  const id = PREFIX + listing.id;
  held.delete(id);
  held.set(id, listing);
  if (held.size > CAP) held.delete(held.keys().next().value!);
  return id;
}

export async function catalogueListing(id: string): Promise<MangaListing | null> {
  const known = held.get(id);
  if (known?.synopsis) return known;
  const full = await fetchListing(Number(id.slice(PREFIX.length))).catch((error) => {
    if (known) return known;
    throw error;
  });
  if (full) listingId(full);
  return full ?? known ?? null;
}

export function listingSummary(listing: MangaListing): MangaSummary {
  return {
    id: listingId(listing),
    title: listing.title,
    altTitle: listing.altTitles[0],
    altTitles: listing.altTitles,
    cover: listing.cover,
    description: listing.synopsis,
    year: listing.year,
    status:
      listing.status === "RELEASING"
        ? "ongoing"
        : listing.status === "FINISHED"
          ? "completed"
          : listing.status?.toLowerCase(),
  };
}

/** The title's chapters from every source that has it, as each one answers. */
export async function streamCatalogueChapters(
  id: string,
  onChunk: (chapters: MangaChapter[]) => void,
  onSource?: (sourceId: string, answer: SourceAnswer) => void,
): Promise<void> {
  const [listing] = await Promise.all([catalogueListing(id), ensureMangaSources()]);
  if (!listing) return;
  const known = new Map(
    linkedIds(listing.key).map((linked) => [splitRouted(linked)?.source ?? "", linked]),
  );
  await Promise.all(
    aggregateSubProviders().map(async (provider) => {
      const copy = known.get(provider.id);
      let state = await checkSource(
        provider,
        listing,
        copy ? { id: copy, title: listing.title, cover: listing.cover } : undefined,
      );
      // The copy met before may have moved inside its source.
      if (copy && state.kind === "missing") state = await checkSource(provider, listing);
      if (state.kind === "found") {
        linkListing(state.manga.id, listing);
        onChunk(state.chapters);
      }
      if (state.kind !== "looking") onSource?.(provider.id, state.kind);
    }),
  );
}

/** The source's own id for a catalogue title, once its chapters have been found there. */
export function copyInSource(id: string, sourceId: string): string | undefined {
  return linkedIds(`a:${id.slice(PREFIX.length)}`).find(
    (linked) => splitRouted(linked)?.source === sourceId,
  );
}
