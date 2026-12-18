export type BpScorePart = {
  /** The score itself: "125/8". */ main: string;
  /** What stands behind it in brackets, as cricket does: "40.2 ov". */ note: string;
};

export function bpScorePart(score: string | undefined): BpScorePart {
  const text = (score ?? "").trim() || "0";
  const hit = /^(.+?)\s*\(([^)]*)\)$/.exec(text);
  return hit ? { main: hit[1], note: hit[2] } : { main: text, note: "" };
}

/** Most scores are "3 : 2". A cricket one is far longer and needs smaller type. */
export function bpScoreSize(length: number): "full" | "long" | "longest" {
  if (length <= 9) return "full";
  return length <= 15 ? "long" : "longest";
}
