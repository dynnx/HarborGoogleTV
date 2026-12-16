import { useEffect, useRef } from "react";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { bpFocusables, currentBpFocus, setBpFocus } from "../use-bp-focus";

/** What can be done with one chapter besides going on reading. */
export function BpMangaChapterMenu({
  title,
  read,
  canUnmark,
  earlierUnread,
  onStart,
  onMark,
  onClose,
}: {
  title: string;
  read: boolean;
  canUnmark: boolean;
  earlierUnread: boolean;
  onStart: () => void;
  onMark: (how: "read" | "unread" | "through") => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const panel = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(
    () =>
      pushBpBack(() => {
        close.current();
        return true;
      }),
    [],
  );
  useEffect(() => {
    const previous = currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"));
    const [first] = bpFocusables(panel.current);
    if (first) setBpFocus(first, { silent: true });
    return () => {
      if (previous?.isConnected) setBpFocus(previous, { silent: true });
    };
  }, []);

  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-label={title}
      className="absolute inset-0 z-[60] flex items-center justify-center bg-[var(--bp-void)]/88 px-[var(--bp-gutter)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_both] motion-reduce:[animation:none]"
    >
      <div
        ref={panel}
        className="flex w-[min(1100px,92vw)] flex-col gap-[clamp(14px,2vh,28px)] overflow-hidden rounded-[var(--bp-r-lg)] bg-[var(--bp-panel)] p-[clamp(18px,2.4vh,40px)]"
      >
        <h2 className="truncate font-display text-[clamp(20px,3.1vh,42px)] font-semibold tracking-[-0.02em] text-ink">
          {title}
        </h2>
        <BpChipRow flush>
          {!read && <BpChip label={t("Mark as read")} onSelect={() => onMark("read")} />}
          {canUnmark && <BpChip label={t("Mark as unread")} onSelect={() => onMark("unread")} />}
          {earlierUnread && (
            <BpChip label={t("Mark this and earlier as read")} onSelect={() => onMark("through")} />
          )}
          <BpChip label={t("Read from the first page")} onSelect={onStart} />
          <BpChip label={t("Close")} onSelect={onClose} />
        </BpChipRow>
      </div>
    </div>
  );
}
