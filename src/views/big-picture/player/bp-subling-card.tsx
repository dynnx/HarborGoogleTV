import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SFX } from "@/lib/sfx";
import { subling, type SublingMeaning, type SublingMore } from "@/lib/subling/tv/engine";
import { flatLine, type SublingWord } from "@/lib/subling/tv/line";
import { saySubling, stopSublingVoice } from "@/lib/subling/tv/voice";
import type { PlayerSrc } from "@/lib/view";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { currentBpFocus, setBpFocus } from "../use-bp-focus";
import { Chip, useBpSubText } from "./bp-subtitle-parts";

const VERY_COMMON = 1000;
const COMMON = 5000;
const IN_USE = 20000;

const lead = "text-[clamp(16px,2.4vh,26px)] leading-[1.4] text-ink";

function Buttons({ children }: { children: ReactNode }) {
  return (
    <div data-sl-row className="flex flex-wrap gap-[clamp(7px,0.7vw,13px)] p-[3px]">
      {children}
    </div>
  );
}

export function BpSublingCard({
  word,
  language,
  native,
  sentence,
  translation,
  src,
  time,
  onStatus,
  onReplay,
  onClose,
}: {
  word: SublingWord;
  language: string;
  native: string;
  sentence: string;
  translation: string;
  src: PlayerSrc;
  time: number;
  onStatus: (status: number) => void;
  onReplay: () => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const css = useBpSubText();
  const root = useRef<HTMLDivElement | null>(null);
  const [meaning, setMeaning] = useState<SublingMeaning | null>(null);
  const [more, setMore] = useState<SublingMore | null>(null);
  const [rank, setRank] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<"no" | "saving" | "yes" | "failed">("no");
  const [kept, setKept] = useState<string | null>(null);
  const [status, setStatus] = useState(word.status);

  const title = useMemo(() => {
    const at = src.episode
      ? ` S${String(src.episode.season).padStart(2, "0")}E${String(src.episode.episode).padStart(2, "0")}`
      : "";
    return `${src.meta.name ?? src.title ?? ""}${at}`;
  }, [src]);
  const key = src.episode
    ? `${src.meta.id}:${src.episode.season}:${src.episode.episode}`
    : src.meta.id;
  const said = flatLine(sentence);

  useEffect(() => {
    let live = true;
    setFailed(false);
    subling.meaning(word.text, language, native).then(
      (m) => {
        if (!live) return;
        setMeaning(m);
        void subling
          .lookedUp({
            word: word.text,
            lang: language,
            translation: m.translation,
            sentence: said,
            title,
          })
          .catch(() => {});
      },
      () => live && setFailed(true),
    );
    subling.more(word.text, language, native).then(
      (m) => live && setMore(m),
      () => live && setMore({ defs: [], examples: [] }),
    );
    subling.rank(word.key, language).then(
      (r) => live && setRank(r),
      () => {},
    );
    return () => {
      live = false;
      stopSublingVoice();
    };
  }, [word.text, word.key, language, native, said, title, attempt]);

  useEffect(() => {
    const first = root.current?.querySelector<HTMLElement>("[data-sl-first] [data-bp-focusable]");
    if (first) setBpFocus(first, { silent: true });
  }, []);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = pushBpBack(() => {
      close.current();
      return true;
    });
    const step = (key: string) => {
      const box = root.current;
      const from = currentBpFocus(box);
      if (!box) return;
      const rows = [...box.querySelectorAll<HTMLElement>("[data-sl-row]")].map((row) => [
        ...row.querySelectorAll<HTMLElement>("[data-bp-focusable]"),
      ]);
      const y = rows.findIndex((row) => from && row.includes(from));
      if (y < 0) {
        setBpFocus(rows[0]?.[0] ?? null, { silent: true });
        return;
      }
      const x = rows[y].indexOf(from as HTMLElement);
      if (key === "ArrowLeft" || key === "ArrowRight") {
        const ahead = (key === "ArrowRight") !== (getComputedStyle(box).direction === "rtl");
        const next = rows[y][x + (ahead ? 1 : -1)];
        if (next) setBpFocus(next, { dir: ahead ? "right" : "left" });
        return;
      }
      const down = key === "ArrowDown";
      // Past the last button the meanings go on, so the panel scrolls under the ring.
      if (down && y === rows.length - 1) box.scrollBy({ top: box.clientHeight * 0.5 });
      else if (!down && box.scrollTop > 0 && y === rows.length - 1) {
        box.scrollBy({ top: -box.clientHeight * 0.5 });
      } else {
        const row = rows[y + (down ? 1 : -1)];
        if (row) setBpFocus(row[Math.min(x, row.length - 1)], { dir: down ? "down" : "up" });
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!/^(Arrow(Up|Down|Left|Right)|Enter| |Escape|Backspace)$/.test(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key.startsWith("Arrow")) step(e.key);
      else if (e.repeat) return;
      else if (e.key === "Enter" || e.key === " ") currentBpFocus(root.current)?.click();
      else close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      back();
    };
  }, []);

  const mark = (next: number) => {
    setStatus(next);
    onStatus(next);
    void subling.setWord(language, word.key, next).catch(() => {});
  };

  const save = async () => {
    if (saved === "saving" || saved === "yes") return;
    setSaved("saving");
    try {
      await subling.save({
        word: word.text,
        lang: language,
        sentence: said,
        sentenceTranslation: translation,
        wordTranslation: meaning?.translation ?? "",
        reading: meaning?.reading ?? "",
        definition: more?.defs[0]?.defs[0] ?? "",
        title,
        site: "Pier",
        key,
        time,
      });
      setSaved("yes");
      if (status === 0) {
        setStatus(1);
        onStatus(1);
      }
    } catch {
      setSaved("failed");
    }
  };

  const keepLine = async () => {
    try {
      if (kept) {
        await subling.dropLine(kept);
        setKept(null);
        return;
      }
      const made = await subling.keepLine({
        // Subling keeps lines by web address; this one only names the film.
        url: `https://harbor.invalid/watch/${encodeURIComponent(key)}`,
        time,
        lang: language,
        text: said,
        translation,
        title,
      });
      setKept(made.id);
    } catch {
      SFX.close();
    }
  };

  const say = (text: string) => void saySubling(text, language).catch(() => {});

  const often =
    rank === 0
      ? ""
      : rank <= VERY_COMMON
        ? t("Very common, number {rank}", { rank })
        : rank <= COMMON
          ? t("Common")
          : rank <= IN_USE
            ? t("Less common")
            : t("Rare");
  const facts = [meaning?.base ? t("A form of {word}", { word: meaning.base }) : "", often]
    .filter(Boolean)
    .join(" · ");
  const statuses: [number, string][] = [
    [0, t("New")],
    [1, t("Learning")],
    [2, t("Known")],
    [3, t("Ignore")],
  ];

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={word.text}
      className="absolute inset-y-0 end-0 flex w-[42vw] flex-col gap-[clamp(10px,1.6vh,20px)] overflow-y-hidden bg-canvas/95 px-[clamp(22px,2.4vw,46px)] py-[calc(clamp(24px,4vh,48px)_+_var(--bp-safe-y,0px))] text-start [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
    >
      <div>
        <h2
          lang={language}
          className="text-[clamp(30px,5.4vh,62px)] font-semibold leading-[1.2] text-ink"
        >
          {word.text}
        </h2>
        {meaning?.reading && <p className={css.muted}>{meaning.reading}</p>}
        <p dir="auto" className="pt-[0.2em] text-[clamp(20px,3.2vh,36px)] leading-[1.3] text-ink">
          {failed
            ? t("Couldn't get the meaning.")
            : meaning
              ? meaning.translation || t("No translation found")
              : "…"}
        </p>
        {facts && <p className={`${css.muted} pt-[0.3em]`}>{facts}</p>}
        {meaning?.note && <p className={css.muted}>{meaning.note}</p>}
      </div>

      {failed && (
        <Buttons>
          <Chip label={t("Try again")} onPress={() => setAttempt((n) => n + 1)} />
        </Buttons>
      )}
      <Buttons>
        {statuses.map(([value, label]) => (
          <Chip
            key={value}
            label={status === value ? `✓ ${label}` : label}
            on={status === value}
            onPress={() => mark(value)}
          />
        ))}
      </Buttons>
      <div data-sl-first className="contents">
        <Buttons>
          <Chip
            label={
              saved === "yes"
                ? t("Saved")
                : saved === "saving"
                  ? t("Saving…")
                  : saved === "failed"
                    ? t("Not saved. Try again")
                    : t("Save word")
            }
            on={saved === "yes"}
            onPress={() => void save()}
          />
          <Chip label={t("Hear word")} onPress={() => say(word.text)} />
          <Chip label={t("Hear line")} onPress={() => say(said)} />
        </Buttons>
      </div>
      <Buttons>
        <Chip label={t("Play line again")} onPress={onReplay} />
        <Chip
          label={kept ? t("Line kept") : t("Keep line")}
          on={!!kept}
          onPress={() => void keepLine()}
        />
      </Buttons>

      {meaning?.dict.map((group) => (
        <p key={group.pos} dir="auto" className={lead}>
          {group.pos && <span className="text-ink-muted">{group.pos} </span>}
          {group.terms.join(", ")}
        </p>
      ))}
      {more && more.defs.length > 0 && (
        <div className="flex flex-col gap-[0.4em]">
          <p className={css.label}>{t("Dictionary")}</p>
          {more.defs.map((group, i) => (
            <p key={i} dir="auto" className={lead}>
              {group.pos && <span className="text-ink-muted">{group.pos} </span>}
              {group.defs.join(" · ")}
            </p>
          ))}
        </div>
      )}
      {more && more.examples.length > 0 && (
        <div className="flex flex-col gap-[0.6em] pb-[4vh]">
          <p className={css.label}>{t("Examples")}</p>
          {more.examples.map((example, i) => (
            <p key={i} className={lead}>
              <span lang={language} dir="auto" className="block">
                {example.text}
              </span>
              <span dir="auto" className="block text-ink-muted">
                {example.translation}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
