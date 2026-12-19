/** A piece of a subtitle line from the engine: `t` text, `w` a word, `k` its key, `s` its status. */
export type SublingToken = { t: string; w: boolean; k: string; s: number };

export type SublingWord = {
  text: string;
  /** "" for a sign on its own ("…", "♪"), which cannot be chosen. */
  key: string;
  status: number;
  before: string;
  after: string;
  /** A space follows. Japanese and Chinese have none. */
  spaced: boolean;
  startsLine: boolean;
};

export const SUBLING_NEW = 0;
export const SUBLING_LEARNING = 1;
export const SUBLING_KNOWN = 2;
export const SUBLING_IGNORED = 3;

const OPENING = new Set("¿¡([{«“‘\"'「『（【-–—");

/** Words with the signs that belong to them, so a line can break between words only. */
export function wordsOfLine(tokens: SublingToken[]): SublingWord[] {
  const out: SublingWord[] = [];
  let lead = "";
  let newLine = false;
  const add = (text: string, key: string, status: number, before: string) => {
    out.push({ text, key, status, before, after: "", spaced: false, startsLine: newLine });
    newLine = false;
    lead = "";
  };
  for (const token of tokens) {
    if (token.w) {
      add(token.t, token.k, token.s, lead);
      continue;
    }
    for (const sign of token.t) {
      const last = out[out.length - 1];
      if (sign === "\n" || sign === "\r") {
        if (lead) add(lead, "", 0, "");
        newLine = true;
      } else if (/\s/.test(sign)) {
        if (lead) lead += " ";
        else if (last) last.spaced = true;
      } else if (!lead && last && !newLine && !last.spaced) {
        // Straight after a word of a language without spaces, 「 still belongs to the next one.
        if (last.key && OPENING.has(sign) && /[「『（【¿¡([{«“‘]/.test(sign)) lead = sign;
        else last.after += sign;
      } else if (OPENING.has(sign) || lead || newLine || !last) lead += sign;
      else add(sign, "", 0, "");
    }
  }
  if (lead) add(lead, "", 0, "");
  return out;
}

/** The next word in a direction, or null past the end of the line. `from` -1 starts at the edge. */
export function nextWord(words: SublingWord[], from: number, step: 1 | -1): number | null {
  for (let i = from < 0 ? (step > 0 ? 0 : words.length - 1) : from + step; words[i]; i += step) {
    if (words[i].key) return i;
  }
  return null;
}

/** Where the remote lands first: the first new word, or the first word. */
export function firstWord(words: SublingWord[]): number | null {
  const fresh = words.findIndex((w) => w.key && w.status === SUBLING_NEW);
  return fresh >= 0 ? fresh : nextWord(words, -1, 1);
}

export type SublingCue = { text: string; start: number };

/** The lines this film has shown, for tracks inside the file, which never say what comes next. */
export class SeenLines {
  private lines: SublingCue[] = [];

  add(cue: SublingCue): void {
    const at = this.lines.findIndex((l) => Math.abs(l.start - cue.start) < 0.05);
    if (at >= 0) this.lines[at] = cue;
    else {
      this.lines.push(cue);
      this.lines.sort((a, b) => a.start - b.start);
      if (this.lines.length > 400) this.lines.shift();
    }
  }

  clear(): void {
    this.lines = [];
  }

  all(): SublingCue[] {
    return this.lines;
  }
}

/** The line before or after the one that starts at `start`. */
export function neighbourLine<T extends { start: number; text: string }>(
  lines: T[],
  start: number,
  step: 1 | -1,
): T | null {
  const list = lines.filter((l) => l.text.trim());
  if (step > 0) return list.find((l) => l.start > start + 0.05) ?? null;
  for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].start < start - 0.05) return list[i];
  return null;
}

export const flatLine = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");

/** Subtitle files carry markup that Pier's own line hides or draws; words must not. */
export function plainLine(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/\\N/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}
