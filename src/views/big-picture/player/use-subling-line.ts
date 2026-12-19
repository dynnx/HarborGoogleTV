import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hasReadings, type SublingTvInUse } from "@/lib/subling/tv/config";
import { subling } from "@/lib/subling/tv/engine";
import {
  SUBLING_LEARNING,
  flatLine,
  wordsOfLine,
  type SublingCue,
  type SublingToken,
  type SublingWord,
} from "@/lib/subling/tv/line";

const KEEP = 300;
const AHEAD = 12;

function keep<T>(map: Map<string, T>, key: string, value: T): void {
  map.set(key, value);
  if (map.size > KEEP) map.delete(map.keys().next().value as string);
}

/** A value from the engine for `key`, remembered, so a line that comes back costs nothing. */
function useRemembered<T>(key: string, load: (() => Promise<T>) | null): T | null {
  const memory = useRef(new Map<string, T>()).current;
  const [, redraw] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  const wanted = !!load && !!key;
  useEffect(() => {
    if (!wanted || memory.has(key)) return;
    let live = true;
    loader.current?.().then(
      (value) => {
        keep(memory, key, value);
        if (live) redraw((n) => n + 1);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [wanted, key, memory]);
  return wanted ? (memory.get(key) ?? null) : null;
}

export type SublingLine = {
  words: SublingWord[];
  translation: string;
  /** Kana or pinyin, by the word as it is written. */
  readings: Record<string, string>;
  glosses: Record<string, string>;
  setStatus: (key: string, status: number) => void;
};

/** A subtitle line the way Subling shows it. `ahead` is what comes next, when that is known. */
export function useSublingLine(
  text: string,
  language: string,
  cfg: SublingTvInUse,
  ahead: SublingCue[],
): SublingLine {
  const [tokens, setTokens] = useState<{ text: string; list: SublingToken[] } | null>(null);
  const [translated] = useState(() => new Map<string, string>());
  const [, redraw] = useState(0);

  useEffect(() => {
    if (!text) return;
    let live = true;
    subling.line(text, language).then(
      (list) => live && setTokens({ text, list }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [text, language]);

  const words = useMemo(() => {
    const list =
      tokens?.text === text ? tokens.list : text ? [{ t: text, w: true, k: "", s: 2 }] : [];
    return wordsOfLine(list);
  }, [tokens, text]);

  const flat = flatLine(text);
  const pair = `${language}>${cfg.native}`;
  const wantsLine = cfg.translation && !!flat;
  const aheadRef = useRef(ahead);
  aheadRef.current = ahead;
  useEffect(() => {
    if (!wantsLine) return;
    let live = true;
    const [from, to] = pair.split(">");
    const missing = (line: string) => !!line && !translated.has(`${pair}\n${line}`);
    const put = (line: string, value: string | null) => {
      if (value) keep(translated, `${pair}\n${line}`, value);
    };
    const next = [...new Set(aheadRef.current.map((c) => flatLine(c.text)))].filter(missing);
    const run = async () => {
      if (missing(flat)) {
        put(flat, await subling.translate(flat, from, to));
        if (live) redraw((n) => n + 1);
      }
      // A few at a time, and not again before most of them are used up.
      if (!live || next.length < AHEAD / 2) return;
      const got = await subling.translateBatch(next.slice(0, AHEAD), from, to);
      next.slice(0, AHEAD).forEach((line, i) => put(line, got[i] ?? null));
    };
    void run().catch(() => {});
    return () => {
      live = false;
    };
  }, [wantsLine, flat, pair, translated]);

  const spelled = useMemo(
    () => [...new Set(words.filter((w) => w.key).map((w) => w.text))],
    [words],
  );
  const readings = useRemembered(
    `${language}\n${flat}`,
    cfg.readings && hasReadings(language) && spelled.length > 0
      ? () => subling.readings(spelled, language)
      : null,
  );
  const explained = useMemo(() => {
    if (cfg.meanings === "none") return [];
    const top = cfg.meanings === "all" ? 3 : SUBLING_LEARNING;
    return [...new Set(words.filter((w) => w.key && w.status <= top).map((w) => w.text))];
  }, [words, cfg.meanings]);
  const glosses = useRemembered(
    `${pair}\n${explained.join("\n")}`,
    explained.length > 0 ? () => subling.glosses(explained, language, cfg.native) : null,
  );

  const setStatus = useCallback(
    (key: string, status: number) =>
      setTokens(
        (now) =>
          now && { ...now, list: now.list.map((x) => (x.k === key ? { ...x, s: status } : x)) },
      ),
    [],
  );

  return {
    words,
    translation: wantsLine ? (translated.get(`${pair}\n${flat}`) ?? "") : "",
    readings: readings ?? {},
    glosses: glosses ?? {},
    setStatus,
  };
}
