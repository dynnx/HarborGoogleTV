import { useEffect, useRef, type ReactNode } from "react";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "../bp-back";
import { currentBpFocus, setBpFocus } from "../use-bp-focus";
import { NOTE, ROW_FLUSH, RoomArt, TogetherAction } from "./bp-together-parts";

/** Someone in the room is asking something. Unlike BpConfirm, saying yes is the first button. */
export function BpTogetherPrompt({
  kicker,
  title,
  note,
  poster,
  acceptIcon,
  acceptLabel,
  declineLabel,
  onAccept,
  onDecline,
}: {
  kicker: string;
  title: string;
  note?: string | null;
  poster?: string;
  acceptIcon?: ReactNode;
  acceptLabel: string;
  declineLabel: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const declineRef = useRef(onDecline);
  declineRef.current = onDecline;

  useEffect(() => {
    SFX.open();
    return pushBpBack(() => {
      declineRef.current();
      return true;
    });
  }, []);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-bp-root]");
    const prev = currentBpFocus(root);
    const first = rowRef.current?.querySelector<HTMLElement>("[data-bp-focusable]");
    if (first) setBpFocus(first, { silent: true });
    return () => {
      if (prev?.isConnected) setBpFocus(prev, { silent: true });
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-label={`${kicker}: ${title}`}
      data-bp-dialog
      className="bp-dialog-scrim absolute inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_oklab,var(--bp-void)_78%,transparent)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
    >
      <div className="flex w-[min(84vw,clamp(560px,52vw,980px))] items-center gap-[clamp(20px,2.4vw,48px)] rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] [[data-bp-studio]_&]:rounded-[16px] [[data-bp-studio]_&]:bg-[var(--bp-panel-2)] p-[clamp(24px,2.8vw,50px)]">
        {poster && (
          <RoomArt
            src={poster}
            className="aspect-[2/3] w-[clamp(110px,17vh,200px)] rounded-[var(--bp-r-sm)]"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-[clamp(8px,1.2vh,16px)]">
          <span className="text-[clamp(13px,1.8vh,21px)] font-semibold text-ink-subtle">
            {kicker}
          </span>
          <h2 className="line-clamp-2 font-display text-[clamp(28px,4vh,46px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink [[data-bp-studio]_&]:text-[clamp(22px,3.2vh,34px)]">
            {title}
          </h2>
          {note && <p className={NOTE}>{note}</p>}
          <span aria-hidden className="h-[clamp(4px,0.8vh,12px)]" />
          <div
            ref={rowRef}
            data-bp-row
            data-bp-scroll-x
            style={ROW_FLUSH}
            className="flex gap-[clamp(9px,0.9vw,16px)]"
          >
            <TogetherAction
              icon={acceptIcon}
              label={acceptLabel}
              primary
              autofocus
              onPress={onAccept}
            />
            <TogetherAction label={declineLabel} onPress={onDecline} />
          </div>
        </div>
      </div>
    </div>
  );
}
