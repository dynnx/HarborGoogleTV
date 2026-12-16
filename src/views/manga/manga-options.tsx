import { useState, type ReactNode } from "react";
import { Dropdown } from "@/components/dropdown";
import { getUiLanguage, useT } from "@/lib/i18n";
import { languageName } from "@/lib/manga/model";
import {
  SAVE_AHEAD,
  saveAheadLabel,
  setMangaReadingPrefs,
  useMangaReadingPrefs,
} from "@/lib/manga/reading-prefs";
import { CARD } from "./manga-sources-panel/shared";
import { loadPrefs, saveUsualLayout } from "./manga-reader/reader-prefs";
import type { ReaderMode } from "./manga-reader/reader-types";

const LANGUAGES = ["en", "es", "pt-br", "fr", "de", "it", "id", "vi", "tr", "ar", "ru", "ja", "ko"];
const AUTOMATIC = "auto";
const LAYOUTS: Array<{ value: ReaderMode; label: string }> = [
  { value: "long", label: "Long strip" },
  { value: "long-h", label: "Horizontal" },
  { value: "paged", label: "Single" },
  { value: "double", label: "Double" },
  { value: "book", label: "Book" },
];

function Row({ label, note, children }: { label: string; note: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-edge-soft/60 px-5 py-4 last:border-b-0">
      <div className="flex min-w-0 max-w-xl flex-1 basis-64 flex-col gap-0.5">
        <span className="text-[14.5px] font-semibold text-ink">{label}</span>
        <span className="text-[12.5px] leading-snug text-ink-muted">{note}</span>
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`flex h-7 w-12 shrink-0 items-center rounded-full px-0.5 transition-colors duration-200 ${on ? "bg-accent" : "bg-edge"}`}
    >
      <span
        className={`h-6 w-6 rounded-full bg-canvas shadow-sm transition-transform duration-200 motion-reduce:transition-none ${on ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0"}`}
      />
    </button>
  );
}

/** How manga is read unless a title says otherwise. */
export function MangaReadingOptions() {
  const t = useT();
  const prefs = useMangaReadingPrefs();
  const [layout, setLayout] = useState(() => {
    const held = loadPrefs();
    return held.autoLayout ? AUTOMATIC : held.mode;
  });
  return (
    <section className={`overflow-hidden ${CARD}`}>
      <Row
        label={t("Chapter language")}
        note={t("What chapters are opened in. A title can be set to another one on its own page.")}
      >
        <Dropdown
          ariaLabel={t("Chapter language")}
          value={prefs.language}
          onChange={(language) => setMangaReadingPrefs({ language })}
          options={[
            {
              value: "",
              label: t("Same as Harbor ({language})", {
                language: languageName(getUiLanguage().split("-")[0].toLowerCase()),
              }),
            },
            ...LANGUAGES.map((code) => ({ value: code, label: languageName(code) })),
          ]}
        />
      </Row>
      <Row
        label={t("Layout")}
        note={t(
          "Choose for me scrolls webtoons and turns pages for manga. What you pick in the reader is remembered for that title.",
        )}
      >
        <Dropdown
          ariaLabel={t("Layout")}
          value={layout}
          onChange={(value) => {
            const next = value as ReaderMode | typeof AUTOMATIC;
            setLayout(next);
            saveUsualLayout(next === AUTOMATIC ? null : next);
          }}
          options={[
            { value: AUTOMATIC, label: t("Choose for me") },
            ...LAYOUTS.map(({ value, label }) => ({ value, label: t(label) })),
          ]}
        />
      </Row>
      <Row
        label={t("Data saver")}
        note={t("Smaller pages from MangaDex. They load faster and look a little softer.")}
      >
        <Toggle
          label={t("Data saver")}
          on={prefs.dataSaver}
          onChange={() => setMangaReadingPrefs({ dataSaver: !prefs.dataSaver })}
        />
      </Row>
    </section>
  );
}

/** What happens to downloads by themselves while reading. */
export function MangaSaveAheadOptions() {
  const t = useT();
  const { saveAhead, deleteRead } = useMangaReadingPrefs();
  return (
    <section className="rounded-2xl border border-edge-soft bg-surface/40">
      <Row
        label={t("Save ahead")}
        note={t("Downloads the next chapters of what you are reading each time you finish one.")}
      >
        <Dropdown
          ariaLabel={t("Save ahead")}
          value={String(saveAhead)}
          onChange={(value) => setMangaReadingPrefs({ saveAhead: Number(value) })}
          options={[...new Set([...SAVE_AHEAD, saveAhead])].map((count) => ({
            value: String(count),
            label: saveAheadLabel(count, t),
          }))}
        />
      </Row>
      <Row
        label={t("Delete once read")}
        note={t("Removes a downloaded chapter after you finish it and close the reader.")}
      >
        <Toggle
          label={t("Delete once read")}
          on={deleteRead}
          onChange={() => setMangaReadingPrefs({ deleteRead: !deleteRead })}
        />
      </Row>
    </section>
  );
}
