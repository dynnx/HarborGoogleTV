import { Search, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { isAndroid } from "@/lib/platform";
import { pushBigPicture } from "@/lib/big-picture";
import type { MangaListing } from "@/lib/manga/directory";
import { searchCatalogue } from "@/lib/manga/search-catalogue";
import { BP_POSTER_COLUMNS, BpGrid, BpGridScroller } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { BpKeyboardSheet } from "../bp-keyboard-sheet";
import { BpSearchField } from "../search/bp-search-input";
import { markBpInteracted, setBpFocus } from "../use-bp-focus";
import { BP_STUDIO_GAP, BpCoversLoading } from "../extensions/bp-room";
import { BpsEmptyState, useBpStudio } from "../studio";
import { BpMangaCard } from "./bp-manga-card";

const TYPING_MS = 350;

// Back from a title lands on the same results.
const last: { query: string; items: MangaListing[] } = { query: "", items: [] };

export function BpMangaSearch() {
  const t = useBpT();
  const studio = useBpStudio();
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
      void searchCatalogue(asked, (merged) => {
        if (stopped) return;
        last.query = asked;
        last.items = merged;
        setItems(merged);
      }).then(({ failed }) => {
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
          <BpGrid columns={BP_POSTER_COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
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
        ) : studio && state === "busy" ? (
          <BpCoversLoading columns={BP_POSTER_COLUMNS} />
        ) : studio ? (
          <BpsEmptyState
            icon={
              state === "failed" ? (
                <WifiOff size={28} strokeWidth={1.8} />
              ) : (
                <Search size={28} strokeWidth={1.8} />
              )
            }
            title={message}
          />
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
