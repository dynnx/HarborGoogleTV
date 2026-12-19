import type { CSSProperties } from "react";
import { SUBLING_LEARNING, SUBLING_NEW, type SublingWord } from "@/lib/subling/tv/line";
import { SUBLING_SIZES, isRtlLanguage, type SublingTvInUse } from "@/lib/subling/tv/config";
import type { SublingLine } from "./use-subling-line";

const SHADOW = "0 0 0.12em #000, 0 0.06em 0.22em rgba(0,0,0,0.9)";
const NEW = "#4ea1ff";
const LEARNING = "#ffb02e";

function underline(word: SublingWord, cfg: SublingTvInUse): CSSProperties {
  const color =
    word.status === SUBLING_NEW ? NEW : word.status === SUBLING_LEARNING ? LEARNING : "transparent";
  return {
    borderBottom: `0.07em solid ${cfg.underlines && word.key ? color : "transparent"}`,
  };
}

/** Subling's two lines: the language being learned, word by word, over the viewer's own. */
export function BpSublingLine({
  line,
  language,
  cfg,
  chosen,
  peek,
  hint,
  wide,
}: {
  line: SublingLine;
  language: string;
  cfg: SublingTvInUse;
  /** The word the remote is on, while a line is being studied. */
  chosen: number | null;
  peek: string;
  hint: string;
  wide: boolean;
}) {
  const studying = chosen !== null;
  const readings = Object.keys(line.readings).length > 0;
  const glosses = Object.keys(line.glosses).length > 0;
  return (
    <div
      className="flex flex-col items-center gap-[0.35em] text-center font-medium text-white"
      style={{
        fontSize: `${SUBLING_SIZES[cfg.size]}vh`,
        lineHeight: 1.25,
        textShadow: SHADOW,
        maxWidth: wide ? "82vw" : "52vw",
      }}
    >
      <p
        lang={language}
        dir={isRtlLanguage(language) ? "rtl" : "ltr"}
        className="flex flex-wrap items-end justify-center gap-y-[0.2em]"
      >
        {line.words.map((word, i) => {
          const on = i === chosen;
          const gloss = line.glosses[word.key] ?? line.glosses[word.text] ?? "";
          return (
            <span key={`${i}:${word.text}`} className="contents">
              {word.startsLine && <span className="h-0 basis-full" />}
              <span
                className="relative inline-flex max-w-full flex-col items-center"
                style={{ marginInlineEnd: word.spaced ? "0.28em" : undefined }}
              >
                {on && peek && (
                  <span
                    dir="auto"
                    className="absolute bottom-full mb-[0.3em] w-max max-w-[40vw] rounded-[0.5em] bg-black/85 px-[0.7em] py-[0.3em] text-[0.6em] leading-[1.3]"
                  >
                    {peek}
                  </span>
                )}
                {readings && (
                  <span className="h-[1.3em] whitespace-nowrap text-[0.46em] leading-[1.3] text-white/80">
                    {line.readings[word.text] ?? ""}
                  </span>
                )}
                <span className="whitespace-pre-wrap">
                  {word.before}
                  <span
                    style={
                      on
                        ? {
                            background: "#fff",
                            color: "#000",
                            textShadow: "none",
                            borderBottom: "0.07em solid #fff",
                            borderRadius: "0.1em",
                            boxShadow: "0 0 0 0.1em #fff",
                          }
                        : underline(word, cfg)
                    }
                  >
                    {word.text}
                  </span>
                  {word.after}
                </span>
                {glosses && (
                  <span
                    dir="auto"
                    className="h-[1.3em] max-w-[9em] truncate px-[0.3em] text-[0.42em] leading-[1.3] text-white/75"
                  >
                    {gloss}
                  </span>
                )}
              </span>
            </span>
          );
        })}
      </p>
      {cfg.translation && (
        <p lang={cfg.native} dir="auto" className="min-h-[1.25em] text-[0.68em] text-white/80">
          {line.translation}
        </p>
      )}
      {studying && hint && (
        <p className="pt-[0.3em] text-[clamp(13px,2vh,22px)] font-normal text-white/70">{hint}</p>
      )}
    </div>
  );
}
