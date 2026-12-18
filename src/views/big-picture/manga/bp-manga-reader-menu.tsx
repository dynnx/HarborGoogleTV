import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookCopy,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  EyeOff,
  File as PageIcon,
  List,
  Play,
  RotateCw,
  ScrollText,
  SkipForward,
  Sun,
  X,
} from "lucide-react";
import type { MangaChapter } from "@/lib/manga/model";
import type { PageBackground } from "@/lib/manga/reading-prefs";
import type { SourceRow } from "@/lib/manga/source-match";
import type { ReaderMode } from "@/lib/manga/tv-reader";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { bpFocusables, setBpFocus } from "../use-bp-focus";
import type { BpMangaPrefs } from "./bp-manga-prefs";
import { SCROLL_SPEEDS } from "./bp-manga-strip";

const ICON = { size: 18, strokeWidth: 2.2 } as const;
const MODE: Record<ReaderMode, { label: string; icon: ReactNode }> = {
  paged: { label: "One page", icon: <PageIcon {...ICON} /> },
  double: { label: "Two pages", icon: <Columns2 {...ICON} /> },
  strip: { label: "One long strip", icon: <ScrollText {...ICON} /> },
};

const BACKGROUNDS: Array<{ id: PageBackground; label: string }> = [
  { id: "black", label: "Background: black" },
  { id: "dark", label: "Background: dark" },
  { id: "gray", label: "Background: gray" },
  { id: "light", label: "Background: light" },
];

type Section = "main" | "chapters" | "sources" | "look";

function step(value: number): number {
  return value >= 0.99 ? 0 : Math.min(1, Math.round(value * 4) / 4 + 0.25);
}

export function BpMangaReaderMenu({
  title,
  chapters,
  index,
  page,
  total,
  mode,
  automatic,
  rtl,
  prefs,
  failed,
  isPrivate,
  read,
  rows,
  sourceId,
  label,
  describeSource,
  onMode,
  onDirection,
  onPrefs,
  onPrivate,
  onAutoScroll,
  onRetry,
  onChapter,
  onSource,
  onHide,
  onClose,
}: {
  title: string;
  chapters: MangaChapter[];
  index: number;
  page: number;
  total: number;
  mode: ReaderMode;
  /** Nothing was picked for this title. */
  automatic: boolean;
  rtl: boolean;
  prefs: BpMangaPrefs;
  failed: boolean;
  isPrivate: boolean;
  read: Set<string>;
  rows: SourceRow[];
  sourceId: string;
  label: (chapter: MangaChapter) => string;
  describeSource: (row: SourceRow) => string;
  onMode: () => void;
  onDirection: () => void;
  onPrefs: (patch: Partial<BpMangaPrefs>) => void;
  onPrivate: () => void;
  onAutoScroll: () => void;
  onRetry: () => void;
  onChapter: (index: number) => void;
  onSource: (id: string) => void;
  onHide: () => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const [section, setSection] = useState<Section>("main");
  const panel = useRef<HTMLDivElement | null>(null);

  useEffect(
    () =>
      pushBpBack(() => {
        if (section === "main") onHide();
        else setSection("main");
        return true;
      }),
    [section, onHide],
  );

  useEffect(() => {
    const cells = bpFocusables(panel.current);
    const current = panel.current?.querySelector<HTMLElement>("[data-current='true'] button");
    const target = current ?? cells[0];
    if (target) setBpFocus(target, { silent: true });
  }, [section]);

  const level = (value: number) => (value === 0 ? t("off") : `${Math.round(value * 100)}%`);
  const done = (
    <BpChip
      label={t("Done")}
      icon={<ChevronLeft {...ICON} />}
      onSelect={() => setSection("main")}
    />
  );
  const hint =
    section === "look" && isPrivate
      ? t(
          "Private reading lasts until you close the reader. Nothing is kept here or sent to your lists.",
        )
      : section !== "main"
        ? t("Back returns to the menu")
        : mode === "strip"
          ? t("Up and down scroll · Left and right jump a page · Back hides this menu")
          : rtl
            ? t("Left turns to the next page · Back hides this menu")
            : t("Right turns to the next page · Back hides this menu");
  const background = BACKGROUNDS.findIndex((one) => one.id === prefs.background);
  const near = Math.max(0, index - 60);

  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-label={t("Reader menu")}
      className="absolute inset-0 z-10 flex flex-col justify-between bg-[linear-gradient(to_bottom,rgba(0,0,0,0.9),rgba(0,0,0,0.7)_14%,transparent_32%,transparent_52%,rgba(0,0,0,0.9)_76%,rgba(0,0,0,0.96))] px-[var(--bp-gutter)] py-[clamp(24px,4.4vh,54px)] text-white"
    >
      <div>
        <h2 className="truncate text-[clamp(19px,3vh,36px)] font-semibold">{title}</h2>
        <p className="truncate text-[clamp(13px,1.9vh,22px)] text-white/70">
          {chapters[index] ? label(chapters[index]) : ""}
        </p>
      </div>
      <div ref={panel} className="flex flex-col gap-[clamp(10px,1.7vh,22px)]">
        {total > 0 && (
          <div className="flex items-center gap-[clamp(12px,1.2vw,24px)] text-[clamp(13px,1.8vh,21px)] font-semibold tabular-nums [[data-bp-studio]_&]:font-medium">
            <span className="shrink-0">{t("Page {n} of {total}", { n: page + 1, total })}</span>
            <span
              aria-hidden
              dir={rtl && mode !== "strip" ? "rtl" : "ltr"}
              className="h-[6px] flex-1 overflow-hidden rounded-full bg-white/20 [[data-bp-studio]_&]:h-[4px] [[data-bp-studio]_&]:bg-white/25"
            >
              <span
                className="block h-full rounded-full bg-[var(--bp-touch)] [[data-bp-studio]_&]:bg-white"
                style={{ width: `${Math.min(100, ((page + 1) / total) * 100)}%` }}
              />
            </span>
            <span className="shrink-0 text-white/65 [[data-bp-studio]_&]:text-white/75">
              {t("Chapter {n} of {total}", { n: index + 1, total: chapters.length })}
            </span>
          </div>
        )}
        <BpChipRow key={section}>
          {section === "main" && (
            <>
              {failed && (
                <BpChip
                  label={t("Try again")}
                  icon={<RotateCw {...ICON} />}
                  selected
                  onSelect={onRetry}
                />
              )}
              <BpChip
                label={
                  automatic
                    ? t("Choose for me: {layout}", { layout: t(MODE[mode].label) })
                    : t(MODE[mode].label)
                }
                icon={MODE[mode].icon}
                onSelect={onMode}
              />
              {mode === "strip" ? (
                <BpChip
                  label={t("Scroll by itself")}
                  icon={<Play {...ICON} />}
                  onSelect={onAutoScroll}
                />
              ) : (
                <BpChip
                  label={rtl ? t("Right to left") : t("Left to right")}
                  icon={rtl ? <ArrowLeft {...ICON} /> : <ArrowRight {...ICON} />}
                  onSelect={onDirection}
                />
              )}
              {mode === "double" && (
                <BpChip
                  label={prefs.singleCover ? t("Cover alone") : t("Cover paired")}
                  onSelect={() => onPrefs({ singleCover: !prefs.singleCover })}
                />
              )}
              <BpChip
                label={t("Chapters")}
                icon={<List {...ICON} />}
                onSelect={() => setSection("chapters")}
              />
              {rows.length > 1 && (
                <BpChip
                  label={t("Source")}
                  icon={<BookCopy {...ICON} />}
                  onSelect={() => setSection("sources")}
                />
              )}
              <BpChip
                label={t("Look")}
                icon={<Sun {...ICON} />}
                onSelect={() => setSection("look")}
              />
              <BpChip
                label={prefs.autoNext ? t("Auto next chapter") : t("Ask before next chapter")}
                icon={<SkipForward {...ICON} />}
                onSelect={() => onPrefs({ autoNext: !prefs.autoNext })}
              />
              <BpChip
                label={t("Previous chapter")}
                icon={<ChevronLeft {...ICON} />}
                disabled={index <= 0}
                onSelect={() => onChapter(index - 1)}
              />
              <BpChip
                label={t("Next chapter")}
                icon={<ChevronRight {...ICON} />}
                disabled={index >= chapters.length - 1}
                onSelect={() => onChapter(index + 1)}
              />
              <BpChip label={t("Close reader")} icon={<X {...ICON} />} onSelect={onClose} />
            </>
          )}
          {section === "chapters" && (
            <>
              {done}
              {chapters.slice(near, index + 61).map((chapter, i) => (
                <span key={chapter.id} data-current={near + i === index} className="shrink-0">
                  <BpChip
                    label={label(chapter)}
                    icon={read.has(chapter.id) ? <Check {...ICON} /> : undefined}
                    selected={near + i === index}
                    onSelect={() => onChapter(near + i)}
                  />
                </span>
              ))}
            </>
          )}
          {section === "sources" && (
            <>
              {done}
              {rows.map((row) => (
                <BpChip
                  key={row.id}
                  label={`${row.name} · ${describeSource(row)}`}
                  selected={row.id === sourceId}
                  disabled={row.state.kind !== "found"}
                  onSelect={() => onSource(row.id)}
                />
              ))}
            </>
          )}
          {section === "look" && (
            <>
              {done}
              <BpChip
                label={t("Dim: {level}", { level: level(prefs.dim) })}
                onSelect={() => onPrefs({ dim: step(prefs.dim) })}
              />
              <BpChip
                label={t("Warmth: {level}", { level: level(prefs.warmth) })}
                onSelect={() => onPrefs({ warmth: step(prefs.warmth) })}
              />
              <BpChip
                label={t(BACKGROUNDS[Math.max(0, background)].label)}
                onSelect={() =>
                  onPrefs({ background: BACKGROUNDS[(background + 1) % BACKGROUNDS.length].id })
                }
              />
              {mode === "strip" && (
                <>
                  <BpChip
                    label={prefs.gap ? t("Gap between pages") : t("No gap between pages")}
                    onSelect={() => onPrefs({ gap: !prefs.gap })}
                  />
                  <BpChip
                    label={t("Scroll speed: {n}", { n: prefs.speed + 1 })}
                    onSelect={() => onPrefs({ speed: (prefs.speed + 1) % SCROLL_SPEEDS.length })}
                  />
                </>
              )}
              <BpChip
                label={isPrivate ? t("Private: not kept") : t("Private reading")}
                icon={<EyeOff {...ICON} />}
                selected={isPrivate}
                onSelect={onPrivate}
              />
            </>
          )}
        </BpChipRow>
        <p className="text-[clamp(11.5px,1.6vh,18px)] text-white/55 [[data-bp-studio]_&]:text-[clamp(13px,1.8vh,20px)] [[data-bp-studio]_&]:text-white/70">
          {hint}
        </p>
      </div>
    </div>
  );
}
