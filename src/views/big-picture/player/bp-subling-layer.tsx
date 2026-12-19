import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { isRtlLanguage, sublingLanguageName, sublingTvOf } from "@/lib/subling/tv/config";
import { subling } from "@/lib/subling/tv/engine";
import {
  SeenLines,
  firstWord,
  neighbourLine,
  nextWord,
  plainLine,
  type SublingCue,
} from "@/lib/subling/tv/line";
import { useSublingSession } from "@/lib/subling/tv/session";
import { setSublingLineShown } from "@/lib/subling/state";
import { saySubling, stopSublingVoice } from "@/lib/subling/tv/voice";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { useBpPlayer } from "./bp-player-context";
import { setBpPlayerKeyHandler } from "./bp-player-key";
import { BpSublingCard } from "./bp-subling-card";
import { BpSublingLine } from "./bp-subling-line";
import type { BpSublingProps } from "./bp-subling";
import { useSublingLine } from "./use-subling-line";
import { useSublingTrack } from "./use-subling-track";

// How long after a line has gone Up still goes back to it.
const RECENT_SEC = 8;
const PEEK_MS = 220;
const NOTE_MS = 7000;

type Study = SublingCue & { at: number | "first" | "last"; wasPlaying: boolean };

export function BpSublingLayer(props: BpSublingProps) {
  const { snap, bridgeRef, src } = props;
  const t = useBpT();
  const { settings, update } = useSettings();
  const { playback, chromeUp, hideChrome, wakeChrome, panel } = useBpPlayer();
  const cfg = useMemo(() => sublingTvOf(settings), [settings]);
  useSublingSession(true, settings, update);
  const { state, search } = useSublingTrack(props, cfg.learning, cfg.native);
  const language = state.kind === "ready" ? state.language : cfg.learning;
  const usable = state.kind === "ready";

  const [study, setStudy] = useState<Study | null>(null);
  const [card, setCard] = useState(false);
  const [peek, setPeek] = useState<{ key: string; text: string } | null>(null);

  const selectedId = snap.subtitleTracks.find((x) => x.selected)?.id ?? null;
  const [seen] = useState(() => new SeenLines());
  const last = useRef<SublingCue | null>(null);
  useEffect(() => {
    seen.clear();
    last.current = null;
  }, [seen, selectedId, src.url]);

  const nowText = usable ? plainLine(snap.subText) : "";
  useEffect(() => {
    if (!nowText) return;
    last.current = { text: nowText, start: snap.subStartSec };
    seen.add(last.current);
  }, [nowText, snap.subStartSec, seen]);
  const shown = study?.text ?? nowText;
  const start = study?.start ?? snap.subStartSec;
  const lines = useCallback((): SublingCue[] => {
    const cues = usable ? bridgeRef.current?.getSelectedTrackCues() : null;
    return cues && cues.length > 0
      ? cues.map((c) => ({ text: plainLine(c.text), start: c.start }))
      : seen.all();
  }, [usable, bridgeRef, seen]);
  const ahead = useMemo(
    () =>
      shown
        ? lines()
            .filter((l) => l.start > start && l.text)
            .slice(0, 24)
        : [],
    [shown, start, lines],
  );

  const line = useSublingLine(shown, language, cfg, ahead);
  const { words } = line;
  const lineShown = !!shown && usable;
  useEffect(() => {
    setSublingLineShown(usable);
    return () => setSublingLineShown(false);
  }, [usable]);

  const tokensReady = words.some((w) => w.key);
  const chosen = !study
    ? null
    : study.at === "first"
      ? (firstWord(words) ?? 0)
      : study.at === "last"
        ? (nextWord(words, -1, -1) ?? 0)
        : study.at;
  // Settled once the words are there: marking one changes which would be the first new one.
  useEffect(() => {
    if (tokensReady && chosen !== null) setStudy((s) => s && { ...s, at: chosen });
  }, [tokensReady, chosen]);
  const word = chosen === null ? undefined : words[chosen];
  const rtl = isRtlLanguage(language);

  const enter = useCallback(
    (cue: SublingCue) => {
      setStudy({ ...cue, at: "first", wasPlaying: playback.playing });
      playback.pause();
      hideChrome();
      SFX.open();
    },
    [playback, hideChrome],
  );

  const leave = useCallback(
    (watch: boolean) => {
      if (!study) return;
      stopSublingVoice();
      setCard(false);
      setStudy(null);
      SFX.close();
      if (watch || study.wasPlaying) playback.play();
      else wakeChrome();
    },
    [study, playback, wakeChrome],
  );

  const clock = useRef(snap.positionSec);
  clock.current = snap.positionSec - snap.subDelaySec;
  const onUp = useRef<() => boolean>(() => false);
  onUp.current = () => {
    if (study || panel !== null || !usable) return false;
    if (chromeUp) {
      const ring = document.querySelector<HTMLElement>(
        "[data-bp-player-surface] [data-bp-focus='true']",
      );
      if (ring?.dataset.bpRestoreKey !== "player:scrub") return false;
    }
    const cue = last.current;
    if (!cue || (!nowText && Math.abs(clock.current - cue.start) > RECENT_SEC)) return false;
    enter(cue);
    return true;
  };
  useEffect(() => setBpPlayerKeyHandler((dir) => dir === "up" && onUp.current()), []);

  const move = (forward: boolean) => {
    if (!study || chosen === null) return;
    const next = nextWord(words, chosen, forward ? 1 : -1);
    if (next !== null) {
      setStudy({ ...study, at: next });
      SFX.navigate(forward ? "right" : "left", "movie");
      return;
    }
    const other = neighbourLine(lines(), study.start, forward ? 1 : -1);
    if (!other) return;
    setStudy({ ...study, ...other, at: forward ? "first" : "last" });
    SFX.navigate(forward ? "right" : "left", "movie");
  };

  const say = (text: string) => void saySubling(text, language).catch(() => {});

  const onKey = useRef<(key: string) => void>(() => {});
  onKey.current = (key) => {
    if (key === "ArrowLeft") move(rtl);
    else if (key === "ArrowRight") move(!rtl);
    else if (key === "ArrowUp") {
      if (word?.key) say(word.text);
    } else if (key === "ArrowDown") leave(true);
    else if (key === "Enter" || key === " ") {
      if (!word?.key) return;
      SFX.click();
      setCard(true);
    } else leave(false);
  };
  const studying = study !== null;
  useEffect(() => {
    if (!studying || card) return;
    const listen = (e: KeyboardEvent) => {
      if (!/^(Arrow(Up|Down|Left|Right)|Enter| |Escape|Backspace)$/.test(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !/^Arrow(Left|Right)$/.test(e.key)) return;
      onKey.current(e.key);
    };
    window.addEventListener("keydown", listen, true);
    const back = pushBpBack(() => {
      onKey.current("Escape");
      return true;
    });
    return () => {
      window.removeEventListener("keydown", listen, true);
      back();
    };
  }, [studying, card]);

  // Playing again from the phone or the remote's own button ends the studying.
  const paused = useRef(false);
  useEffect(() => {
    if (!studying) paused.current = false;
    else if (!playback.playing) paused.current = true;
    else if (paused.current) {
      setCard(false);
      setStudy(null);
    }
  }, [studying, playback.playing]);

  const peekAt = studying && !card && word?.key ? `${language}:${word.text}` : "";
  useEffect(() => {
    if (!peekAt || !word) return;
    let live = true;
    const timer = setTimeout(() => {
      subling.meaning(word.text, language, cfg.native).then(
        (m) => {
          if (live) setPeek({ key: peekAt, text: m.translation || t("No translation found") });
        },
        () => {},
      );
    }, PEEK_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peekAt, cfg.native]);

  const note = useNote(
    usable
      ? ""
      : search === "searching"
        ? t("Getting {language} subtitles…", {
            language: sublingLanguageName(cfg.learning, settings.uiLanguage),
          })
        : state.kind === "pictures" && search === "none"
          ? t("These subtitles are pictures, so Subling can't read them.")
          : search === "nothing"
            ? t("There are no {language} subtitles for this video.", {
                language: sublingLanguageName(cfg.learning, settings.uiLanguage),
              })
            : "",
  );

  if (panel !== null && !study) return null;
  const hint = t("Left and Right: next word · OK: meaning · Up: hear it · Down: keep watching");
  return (
    <div data-bp-overlay={studying ? "true" : undefined} className="contents">
      {studying && (
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[55%]"
          style={{ background: "linear-gradient(to top, rgba(0,0,0,0.82), transparent)" }}
        />
      )}
      {(lineShown || note) && (
        <div
          className="absolute flex justify-center transition-[bottom] duration-[var(--bp-dur)] motion-reduce:transition-none"
          style={{
            insetInlineStart: 0,
            width: card ? "58vw" : "100vw",
            // A note goes higher, as Pier's own subtitles may be on under it.
            bottom: `calc(max(var(--bp-player-dock, 0px), ${lineShown ? 5 : 22}vh) + var(--bp-safe-y, 0px))`,
          }}
        >
          {lineShown ? (
            <BpSublingLine
              line={line}
              language={language}
              cfg={cfg}
              chosen={study && tokensReady ? chosen : null}
              peek={peek?.key === peekAt ? peek.text : ""}
              hint={card ? "" : hint}
              wide={!card}
            />
          ) : (
            <p className="rounded-[0.5em] bg-black/75 px-[0.9em] py-[0.45em] text-[clamp(15px,2.3vh,24px)] text-white">
              {note}
            </p>
          )}
        </div>
      )}
      {study && card && word?.key && (
        <BpSublingCard
          key={`${study.start}:${chosen}`}
          word={word}
          language={language}
          native={cfg.native}
          sentence={study.text}
          translation={line.translation}
          src={src}
          time={study.start}
          onStatus={(status) => line.setStatus(word.key, status)}
          onReplay={() => {
            playback.seekTo(Math.max(0, study.start + snap.subDelaySec - 0.2));
            leave(true);
          }}
          onClose={() => {
            SFX.close();
            setCard(false);
          }}
        />
      )}
    </div>
  );
}

/** A message over the film that goes away by itself. */
function useNote(text: string): string {
  const [old, setOld] = useState("");
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => setOld(text), NOTE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return text === old ? "" : text;
}
