import { useMemo, useState } from "react";
import { Dropdown } from "@/components/dropdown";
import { useT, useUiLanguage } from "@/lib/i18n";
import { filterPluginList, listLanguages, type ListedPlugin } from "@/lib/plugins/list-filter";

/** Lists this short are easier to read than to search. */
const WORTH_SEARCHING = 12;
const STEP = 60;

function nameOf(code: string, uiLanguage: string): string {
  try {
    return new Intl.DisplayNames([uiLanguage], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Search and language filter for a long list of plugins, shown a part at a time. */
export function usePluginListFilter<T extends ListedPlugin>(items: T[]) {
  const t = useT();
  const uiLanguage = useUiLanguage();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [limit, setLimit] = useState(STEP);
  const languages = useMemo(
    () =>
      listLanguages(items)
        .map((value) => ({ value, label: nameOf(value, uiLanguage) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [items, uiLanguage],
  );
  const found = useMemo(() => filterPluginList(items, query, language), [items, query, language]);
  const long = items.length > WORTH_SEARCHING;
  const left = found.length - limit;

  const bar = long ? (
    <div className="flex flex-wrap items-center gap-2.5 px-5 py-3">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(STEP);
        }}
        aria-label={t("Search this list")}
        placeholder={t("Search this list")}
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        className="h-11 min-w-[180px] flex-1 rounded-xl bg-canvas px-4 text-[14px] text-ink outline-none ring-1 ring-edge-soft placeholder:text-ink-subtle focus:ring-accent"
      />
      {languages.length > 1 && (
        <Dropdown
          value={language}
          ariaLabel={t("Language")}
          options={[{ value: "", label: t("All languages") }, ...languages]}
          onChange={(value) => {
            setLanguage(value);
            setLimit(STEP);
          }}
        />
      )}
    </div>
  ) : null;

  const more =
    left > 0 ? (
      <button
        type="button"
        onClick={() => setLimit((n) => n + STEP)}
        className="w-full px-5 py-3.5 text-center text-[13.5px] font-semibold text-ink-muted hover:text-ink"
      >
        {t("Show more ({count} left)", { count: left })}
      </button>
    ) : long && !found.length ? (
      <p className="px-5 py-6 text-center text-[13.5px] text-ink-muted">
        {t("Nothing in this list matches.")}
      </p>
    ) : null;

  return { shown: found.slice(0, limit), bar, more };
}
