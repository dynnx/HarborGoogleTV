import { useEffect, useRef, useState } from "react";
import {
  AArrowDown,
  AArrowUp,
  ChevronLeft,
  ChevronRight,
  List,
  RotateCw,
  Sun,
  X,
} from "lucide-react";
import type { EBookChapter } from "@/lib/ebook/providers";
import { pushBpBack } from "../bp-back";
import { bpFocusables } from "../bp-focus-core";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { setBpFocus } from "../use-bp-focus";
import { BOOK_PAPERS, BOOK_SIZES, type BookPrefs } from "./bp-books-state";

const ICON = { size: 18, strokeWidth: 2.2 };
const AROUND = 60;

export function BpBookMenu({
  title,
  chapters,
  index,
  share,
  failed,
  prefs,
  label,
  onPrefs,
  onRetry,
  onChapter,
  onHide,
  onClose,
}: {
  title: string;
  chapters: EBookChapter[];
  index: number;
  share: number;
  failed: boolean;
  prefs: BookPrefs;
  label: (chapter: EBookChapter, index: number) => string;
  onPrefs: (patch: Partial<BookPrefs>) => void;
  onRetry: () => void;
  onChapter: (index: number) => void;
  onHide: () => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const [list, setList] = useState(false);
  const panel = useRef<HTMLDivElement | null>(null);

  useEffect(
    () =>
      pushBpBack(() => {
        if (list) setList(false);
        else onHide();
        return true;
      }),
    [list, onHide],
  );

  useEffect(() => {
    const target =
      panel.current?.querySelector<HTMLElement>("[data-current='true'] button") ??
      bpFocusables(panel.current)[0];
    if (target) setBpFocus(target, { silent: true });
  }, [list]);

  const near = Math.max(0, index - AROUND);
  const paper = BOOK_PAPERS[prefs.paper];
  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-label={t("Reader menu")}
      className="absolute inset-0 z-10 flex flex-col justify-between bg-[linear-gradient(to_bottom,rgba(0,0,0,0.97),rgba(0,0,0,0.94)_13%,transparent_30%,transparent_56%,rgba(0,0,0,0.93)_74%,rgba(0,0,0,0.97))] px-[var(--bp-gutter)] py-[clamp(24px,4.4vh,54px)] text-white"
    >
      <div>
        <h2 dir="auto" className="truncate text-[clamp(19px,3vh,36px)] font-semibold">
          {title}
        </h2>
        <p dir="auto" className="truncate text-[clamp(13px,1.9vh,22px)] text-white/70">
          {chapters[index] ? label(chapters[index], index) : ""}
        </p>
      </div>
      <div ref={panel} className="flex flex-col gap-[clamp(10px,1.7vh,22px)]">
        <div className="flex items-center gap-[clamp(12px,1.2vw,24px)] text-[clamp(13px,1.8vh,21px)] font-semibold tabular-nums [[data-bp-studio]_&]:font-medium">
          <span className="shrink-0">{t("{n}% of this chapter", { n: share })}</span>
          <span
            aria-hidden
            className="h-[6px] flex-1 overflow-hidden rounded-full bg-white/20 [[data-bp-studio]_&]:h-[4px] [[data-bp-studio]_&]:bg-white/25"
          >
            <span
              className="block h-full rounded-full bg-[var(--bp-touch)] [[data-bp-studio]_&]:bg-white"
              style={{ width: `${share}%` }}
            />
          </span>
          <span className="shrink-0 text-white/65 [[data-bp-studio]_&]:text-white/75">
            {t("Chapter {n} of {total}", { n: index + 1, total: chapters.length })}
          </span>
        </div>
        <BpChipRow key={String(list)}>
          {list ? (
            <>
              <BpChip
                label={t("Done")}
                icon={<ChevronLeft {...ICON} />}
                onSelect={() => setList(false)}
              />
              {chapters.slice(near, index + AROUND + 1).map((chapter, i) => (
                <span key={chapter.id} data-current={near + i === index} className="shrink-0">
                  <BpChip
                    label={label(chapter, near + i)}
                    selected={near + i === index}
                    onSelect={() => onChapter(near + i)}
                  />
                </span>
              ))}
            </>
          ) : (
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
                label={t("Larger text")}
                icon={<AArrowUp {...ICON} />}
                disabled={prefs.size >= BOOK_SIZES.length - 1}
                onSelect={() => onPrefs({ size: prefs.size + 1 })}
              />
              <BpChip
                label={t("Smaller text")}
                icon={<AArrowDown {...ICON} />}
                disabled={prefs.size <= 0}
                onSelect={() => onPrefs({ size: prefs.size - 1 })}
              />
              <BpChip
                label={t("Background: {name}", { name: t(paper.name) })}
                icon={<Sun {...ICON} />}
                onSelect={() => onPrefs({ paper: (prefs.paper + 1) % BOOK_PAPERS.length })}
              />
              <BpChip
                label={t("Chapters")}
                icon={<List {...ICON} />}
                onSelect={() => setList(true)}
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
              <BpChip label={t("Close book")} icon={<X {...ICON} />} onSelect={onClose} />
            </>
          )}
        </BpChipRow>
        <p className="text-[clamp(11.5px,1.6vh,18px)] text-white/55 [[data-bp-studio]_&]:text-[clamp(13px,1.8vh,20px)] [[data-bp-studio]_&]:text-white/70">
          {list
            ? t("Back returns to the menu")
            : t("Right turns to the next page · Back hides this menu")}
        </p>
      </div>
    </div>
  );
}
