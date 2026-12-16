import { mergeSearch, searchListings, type MangaListing, type MangaListingPage } from "./directory";
import type { MangaSummary } from "./model";
import { routedId } from "./source-match";
import { aggregateSubProviders, ensureMangaSources } from "./sources";

const SOURCE_TIMEOUT_MS = 20_000;

/** Searches the catalogue and every source at once. Catalogue titles come first. */
export async function searchCatalogue(
  query: string,
  onItems: (items: MangaListing[]) => void,
): Promise<{ failed: boolean }> {
  let page: MangaListingPage | null = null;
  let failed = false;
  const hits: MangaSummary[] = [];
  const show = () => onItems(mergeSearch(query, page, hits));
  const catalogue = searchListings(query).then(
    (next) => {
      page = next;
      show();
    },
    () => {
      failed = true;
    },
  );
  const sources = ensureMangaSources().then(() =>
    Promise.all(
      aggregateSubProviders().map(async (provider) => {
        const found = await Promise.race([
          provider.search(query, 0).catch(() => [] as MangaSummary[]),
          new Promise<MangaSummary[]>((r) => setTimeout(() => r([]), SOURCE_TIMEOUT_MS)),
        ]);
        hits.push(...found.map((one) => ({ ...one, id: routedId(provider.id, one.id) })));
        // Catalogue titles come first, so a source that is quicker waits for them.
        await catalogue;
        if (found.length > 0) show();
      }),
    ),
  );
  await Promise.allSettled([catalogue, sources]);
  return { failed };
}
