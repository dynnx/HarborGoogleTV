import { useEffect, useRef, type ReactNode } from "react";
import { Users } from "lucide-react";
import { exitBigPicture, pushBigPicture } from "@/lib/big-picture";
import { SFX } from "@/lib/sfx";
import type { ScoredStream } from "@/lib/streams/types";
import { useView, type PlayEpisode } from "@/lib/view";
import { formatSize, streamSummaryParts } from "@/views/play-picker/picker-utils";
import { pushBpBack } from "./bp-back";
import { useBpT } from "./bp-i18n";
import { bpTvShell } from "./bp-logic";
import { BpsButton, BpsDialog, useBpStudio } from "./studio";
import { currentBpFocus, setBpFocus } from "./use-bp-focus";

/** Told to whoever asked for the title from elsewhere, such as a paired phone. */
export const BP_NOTHING_TO_PLAY = "bp:nothing-to-play";

function useNothingToPlay() {
  useEffect(() => {
    window.dispatchEvent(new Event(BP_NOTHING_TO_PLAY));
  }, []);
}

function useSeededFocus(ref: React.RefObject<HTMLButtonElement | null>, onBack: () => void) {
  useEffect(() => {
    const prev = currentBpFocus(document.querySelector<HTMLElement>("[data-bp-root]"));
    if (ref.current) setBpFocus(ref.current, { silent: true });
    return () => {
      if (prev?.isConnected) setBpFocus(prev, { silent: true });
    };
  }, [ref]);

  useEffect(
    () =>
      pushBpBack(() => {
        onBack();
        return true;
      }),
    [onBack],
  );
}

type DialogProps = {
  title: string;
  body: string;
  /** Said about the stream itself, in a card under the text. */
  facts?: StreamFacts;
  /** The first one gets the remote. */
  actions: DialogAction[];
  onBack: () => void;
};

type DialogAction = { label: string; loud?: boolean; closes?: boolean; onSelect: () => void };

type StreamFacts = { name: string; seeders: string | null; details: string[] };

function BpStreamDialog(props: DialogProps) {
  return useBpStudio() ? <StudioDialog {...props} /> : <ClassicDialog {...props} />;
}

function StudioDialog({ title, body, facts, actions, onBack }: DialogProps) {
  return (
    <BpsDialog
      title={title}
      description={body}
      onClose={onBack}
      width="680px"
      actions={actions.map((a, i) => (
        <BpsButton
          key={a.label}
          tone={a.loud ? "primary" : "secondary"}
          autofocus={i === 0}
          onSelect={a.onSelect}
        >
          {a.label}
        </BpsButton>
      ))}
    >
      {facts && (
        <div className="mx-[clamp(10px,1vw,16px)] flex flex-col gap-[4px] rounded-[8px] bg-raised px-[clamp(14px,1.3vw,24px)] py-[clamp(10px,1.6vh,18px)]">
          <span className="line-clamp-2 text-[clamp(15px,2.1vh,23px)] font-medium text-ink [overflow-wrap:anywhere]">
            {facts.name}
          </span>
          <span className="text-[clamp(13.5px,1.9vh,21px)] tabular-nums text-ink-muted">
            {[facts.seeders, ...facts.details].filter(Boolean).join(" · ")}
          </span>
        </div>
      )}
    </BpsDialog>
  );
}

function ClassicDialog({ title, body, facts, actions, onBack }: DialogProps) {
  const seedRef = useRef<HTMLButtonElement | null>(null);
  useSeededFocus(seedRef, onBack);
  return (
    <BpDialogShell title={title} body={body} extra={facts && <ClassicFacts {...facts} />}>
      {actions.map((a, i) => (
        <button
          key={a.label}
          ref={i === 0 ? seedRef : undefined}
          type="button"
          data-bp-focusable
          data-bp-chip
          data-bp-autofocus={i === 0 ? "true" : undefined}
          onClick={() => {
            if (a.closes) SFX.close();
            else SFX.click();
            a.onSelect();
          }}
          className={a.loud ? BTN_LOUD : BTN_QUIET}
        >
          {a.label}
        </button>
      ))}
    </BpDialogShell>
  );
}

function ClassicFacts({ name, seeders, details }: StreamFacts) {
  return (
    <div className="flex flex-col gap-[clamp(6px,0.8vh,12px)] rounded-[var(--bp-r-sm)] border border-[var(--bp-edge)] bg-[var(--bp-panel-2)] px-[clamp(16px,1.4vw,28px)] py-[clamp(12px,1.5vh,20px)]">
      <span className="line-clamp-2 font-mono text-[clamp(12.5px,1.7vh,19px)] text-ink [overflow-wrap:anywhere]">
        {name}
      </span>
      <span className="flex flex-wrap items-center gap-x-[clamp(10px,1vw,18px)] gap-y-1 text-[clamp(12px,1.6vh,18px)] font-medium text-ink-subtle">
        {seeders && (
          <span className="flex items-center gap-1.5">
            <Users size={15} strokeWidth={2.2} />
            {seeders}
          </span>
        )}
        {details.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </span>
    </div>
  );
}

function BpDialogShell({
  title,
  body,
  extra,
  children,
}: {
  title: string;
  body: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-label={title}
      data-bp-dialog
      className="absolute inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_oklab,var(--bp-void)_80%,transparent)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_both] motion-reduce:[animation:none]"
    >
      <div className="flex w-[min(88vw,720px)] flex-col gap-[clamp(18px,2.4vh,32px)] rounded-[var(--bp-r-lg)] border border-[var(--bp-edge-2)] bg-[var(--bp-panel)] p-[clamp(26px,3vw,46px)]">
        <div className="flex flex-col gap-[clamp(6px,0.9vh,13px)]">
          <h2 className="font-display text-[clamp(20px,2.9vh,35px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            {title}
          </h2>
          <p className="text-[clamp(13px,1.8vh,20px)] leading-relaxed text-ink-subtle">{body}</p>
        </div>
        {extra}
        <div
          data-bp-row
          data-bp-scroll-x
          style={{ paddingInline: 0, marginInline: 0, containIntrinsicSize: "auto 100px" }}
          className="flex gap-[clamp(9px,0.9vw,16px)] overflow-x-auto py-[26px] -my-[26px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

const BTN_BASE =
  "h-[clamp(48px,5.6vh,66px)] shrink-0 rounded-[var(--bp-r-xs)] px-[clamp(18px,1.6vw,32px)] text-[clamp(14px,1.95vh,22px)] font-bold";
const BTN_QUIET = `${BTN_BASE} border border-[var(--bp-edge-2)] text-ink`;
const BTN_LOUD = `${BTN_BASE} bg-[var(--bp-on)] text-ink`;

export function BpP2pDialog({
  stream,
  onConfirm,
  onCancel,
}: {
  stream: ScoredStream;
  onConfirm: (remember: boolean) => void;
  onCancel: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const size = stream.size != null ? formatSize(stream.size) : "";
  const summary = streamSummaryParts(stream).filter((p) => !/seed/i.test(p));

  return (
    <BpStreamDialog
      title={t("Stream this via peer-to-peer?")}
      body={t(
        "This source isn't cached on your debrid, so Harbor would pull it directly from peers. It can take a moment to start and may buffer on low-seed torrents.",
      )}
      facts={{
        name: stream.parsedTitle || stream.title || stream.name || t("This source"),
        seeders: stream.seeders != null ? t("{n} seeders", { n: stream.seeders }) : null,
        details: studio ? summary : [size, summary.join(" · ")].filter(Boolean),
      }}
      actions={[
        { label: t("Cancel"), closes: true, onSelect: onCancel },
        { label: t("Stream"), loud: true, onSelect: () => onConfirm(false) },
        { label: t("Always stream P2P"), onSelect: () => onConfirm(true) },
      ]}
      onBack={onCancel}
    />
  );
}

export function BpDebridDownDialog({
  onTryAgain,
  onBack,
}: {
  onTryAgain: () => void;
  onBack: () => void;
}) {
  const t = useBpT();
  return (
    <BpStreamDialog
      title={t("Your debrid service can't process this right now.")}
      body={t(
        "Real-Debrid, TorBox, AllDebrid and Premiumize all have brief outages where they stop returning links. Wait a few minutes and try again, or check the service's status page.",
      )}
      actions={[
        { label: t("Try again"), loud: true, onSelect: onTryAgain },
        { label: t("Back"), closes: true, onSelect: onBack },
      ]}
      onBack={onBack}
    />
  );
}

export function BpNoSourcesDialog({ title, onClose }: { title: string; onClose: () => void }) {
  const t = useBpT();
  const { openSettings } = useView();
  useNothingToPlay();

  return (
    <BpStreamDialog
      title={t("No streaming sources yet")}
      body={t(
        "Harbor needs at least one streaming source before it can play {title}. Install a stream addon or add a debrid key in settings.",
        { title },
      )}
      actions={[
        { label: t("Back"), loud: true, closes: true, onSelect: onClose },
        {
          label: bpTvShell() ? t("Get add-ons") : t("Leave Big Picture and open settings"),
          onSelect: () => {
            // On a television there is nothing behind Big Picture to leave for.
            if (bpTvShell()) {
              onClose();
              pushBigPicture({ kind: "more-addons" });
              return;
            }
            exitBigPicture();
            openSettings("streaming");
          },
        },
      ]}
      onBack={onClose}
    />
  );
}

export function BpAutoExhaustedDialog({
  title,
  episode,
  triedCount,
  onBrowse,
  onBack,
}: {
  title: string;
  episode?: PlayEpisode;
  triedCount: number;
  onBrowse: () => void;
  onBack: () => void;
}) {
  const t = useBpT();
  useNothingToPlay();
  const label = episode
    ? `${title} S${episode.imdbSeason ?? episode.season}E${String(episode.imdbEpisode ?? episode.episode).padStart(2, "0")}`
    : title;

  return (
    <BpStreamDialog
      title={t("We could not find a working stream")}
      body={t(
        "Harbor tried {n} sources for {title} and none of them played. Usually that means a debrid key has expired, no stream addon is installed yet, or nothing has this title cached.",
        { n: triedCount, title: label },
      )}
      actions={[
        { label: t("Browse sources"), loud: true, onSelect: onBrowse },
        { label: t("Back"), closes: true, onSelect: onBack },
      ]}
      onBack={onBrowse}
    />
  );
}
