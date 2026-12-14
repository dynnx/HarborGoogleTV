import { useCallback, useEffect, useRef, useState } from "react";
import { isAndroid } from "@/lib/platform";
import { pushBigPicture } from "@/lib/big-picture";
import {
  mergeSearch,
  searchListings,
  type MangaListing,
  type MangaListingPage,
} from "@/lib/manga/directory";
import type { MangaSummary } from "@/lib/manga/model";
import { routedId } from "@/lib/manga/source-match";
import { aggregateSubProviders, ensureMangaSources } from "@/lib/manga/sources";
import { BP_POSTER_COLUMNS, BpGrid, BpGridScroller } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { BpKeyboardSheet } from "../bp-keyboard-sheet";
import { BpSearchField } from "../search/bp-search-input";
import { markBpInteracted, setBpFocus } from "../use-bp-focus";
import { BpMangaCard } from "./bp-manga-card";

const TYPING_MS = 350;
const SOURCE_TIMEOUT_MS = 20_000;

// Back from a title lands on the same results.
const last: { query: string; items: MangaListing[] } = { query: "", items: [] };

export function BpMangaSearch() {
  const t = useBpT();
  const [query, setQuery] = useState(last.query);
  const [items, setItems] = useState(last.items);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(
    last.items.length > 0 ? "done" : "idle",
  );
  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const asked = query.trim();
    if (asked === last.query && last.items.length > 0) return;
    if (asked.length < 2) {
      setItems([]);
      setState("idle");
      return;
    }
    let stopped = false;
    setState("busy");
    const timer = window.setTimeout(() => {
      let page: MangaListingPage | null = null;
      let failed = false;
      const hits: MangaSummary[] = [];
      const show = () => {
        if (stopped) return;
        const merged = mergeSearch(asked, page, hits);
        last.query = asked;
        last.items = merged;
        setItems(merged);
      };
      const catalogue = searchListings(asked)
        .then((next) => {
          page = next;
          show();
        })
        .catch(() => {
          failed = true;
        });
      const sources = ensureMangaSources().then(() =>
        Promise.all(
          aggregateSubProviders().map(async (provider) => {
            const found = await Promise.race([
              provider.search(asked, 0).catch(() => []),
              new Promise<MangaSummary[]>((r) => setTimeout(() => r([]), SOURCE_TIMEOUT_MS)),
            ]);
            hits.push(...found.map((one) => ({ ...one, id: routedId(provider.id, one.id) })));
            // Catalogue titles come first, so a source that is quicker waits for them.
            await catalogue;
            if (found.length > 0) show();
          }),
        ),
      );
      void Promise.allSettled([catalogue, sources]).then(() => {
        if (!stopped) setState(failed && last.items.length === 0 ? "failed" : "done");
      });
    }, TYPING_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const startTyping = useCallback(() => {
    markBpInteracted();
    setTyping(true);
    if (isAndroid()) inputRef.current?.focus();
  }, []);
  const stopTyping = useCallback(() => {
    setTyping(false);
    setBpFocus(inputRef.current, { silent: true });
  }, []);

  const message =
    state === "idle"
      ? t("Search by name, in English or Japanese.")
      : state === "busy"
        ? t("Searching…")
        : state === "failed"
          ? t("The search didn't go through. Check the connection and try again.")
          : t("Nothing found for “{query}”.", { query: query.trim() });

  return (
    <div className="relative flex h-full flex-col gap-[clamp(11px,1.4vh,22px)] px-[var(--bp-gutter)] pt-[var(--bp-page-top)]">
      <BpSearchField
        query={query}
        onQuery={setQuery}
        typing={typing}
        onStartTyping={startTyping}
        inputRef={inputRef}
        placeholder="Search manga"
        phone={false}
      />
      <BpGridScroller>
        {items.length > 0 ? (
          <BpGrid columns={BP_POSTER_COLUMNS}>
            {items.map((listing) => (
              <BpMangaCard
                key={listing.key}
                listing={listing}
                row="search"
                fluid
                onOpen={() => pushBigPicture({ kind: "manga-title", listing })}
              />
            ))}
          </BpGrid>
        ) : (
          <p className="py-[12vh] text-center text-[clamp(13.5px,1.95vh,22px)] font-medium text-ink-subtle">
            {message}
          </p>
        )}
      </BpGridScroller>
      {!isAndroid() && (
        <BpKeyboardSheet
          open={typing}
          onChar={(c) => setQuery((q) => q + c)}
          onBackspace={() => setQuery((q) => q.slice(0, -1))}
          onClear={() => setQuery("")}
          onDone={stopTyping}
        />
      )}
    </div>
  );
}
