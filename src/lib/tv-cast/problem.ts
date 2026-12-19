/** Something the viewer is told: a sentence to translate, and what goes in its gaps. */
export type CastSaid = { text: string; vars?: Record<string, string> };

export class CastProblem extends Error {
  readonly said: CastSaid;
  constructor(text: string, vars?: Record<string, string>) {
    super(text);
    this.name = "CastProblem";
    this.said = { text, vars };
  }
}

// The words HarborCastWire.why and HarborCastChannel give.
const WHY: Record<string, string> = {
  refused: "{name} refused the connection. Try restarting it.",
  unreachable: "Couldn't reach {name}. Check that it's on and on the same Wi-Fi.",
  tls: "{name} didn't accept a secure connection. Update its software if this keeps happening.",
  silent: "{name} stopped answering. It may have gone to sleep or left the Wi-Fi.",
  ended: "{name} ended the connection. Another app or phone may have taken it over.",
  dropped: "{name} dropped the connection. Wake its screen and try again.",
};

export function unreachable(why: string, name: string): CastProblem {
  return new CastProblem(WHY[why] ?? WHY.dropped, { name });
}

export function castSaid(error: unknown, name: string): CastSaid {
  if (error instanceof CastProblem) return error.said;
  return unreachable(error instanceof Error ? error.message : "dropped", name).said;
}
