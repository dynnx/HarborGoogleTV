import { sameSecret } from "@/lib/lan-trust-host";
import { publicKey } from "./vault";
import { answer, cleanText, refuse, type LinkAnswer } from "./types";

const LIFETIME_MS = 120_000;
const MAX_FAILURES = 5;
// Codes shown per ten minutes. With five guesses each, a four digit code stays out of reach.
const MAX_STARTS = 6;
const WINDOW_MS = 600_000;

export type LinkCode = { code: string; device: string };

type Pairing = { deviceId: string; name: string; code: string; expires: number; failures: number };

function randomCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 10_000).padStart(4, "0");
}

type PairingDeps = {
  show: (code: LinkCode | null) => void;
  add: (id: string, name: string, key: string | null) => Promise<string>;
  /** This device's own key, which the phone keeps for later. */
  key?: () => Promise<string>;
  paired: (name: string) => void;
  now?: () => number;
  code?: () => string;
};

/** Shows a code on the television for a phone to repeat, and hands out its token. */
export class LinkPairing {
  private current: Pairing | null = null;
  private starts: number[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly deps: PairingDeps;

  constructor(deps: PairingDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  start(body: Record<string, unknown>): LinkAnswer {
    const id = body.deviceId;
    if (typeof id !== "string" || id.length < 8 || id.length > 100) return refuse(400, "deviceId");
    const now = this.now();
    this.starts = this.starts.filter((at) => now - at <= WINDOW_MS);
    // One phone at a time: another may not replace the code someone is typing.
    if (this.current && this.current.expires > now && this.current.deviceId !== id)
      return refuse(429, "busy");
    if (this.starts.length > 0 && now - this.starts[this.starts.length - 1] < 2_000)
      return refuse(429, "slow-down");
    if (this.starts.length >= MAX_STARTS) return refuse(429, "slow-down");
    this.starts.push(now);
    const name = cleanText(body.deviceName, 40) ?? "iPhone";
    const code = this.deps.code?.() ?? randomCode();
    this.current = { deviceId: id, name, code, expires: now + LIFETIME_MS, failures: 0 };
    this.deps.show({ code, device: name });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), LIFETIME_MS);
    return answer({ expiresIn: LIFETIME_MS / 1000 });
  }

  async finish(body: Record<string, unknown>): Promise<LinkAnswer> {
    const { deviceId, code } = body;
    if (typeof deviceId !== "string" || typeof code !== "string") return refuse(400, "code");
    const pairing = this.current;
    if (!pairing || pairing.expires <= this.now() || pairing.deviceId !== deviceId)
      return refuse(403, "expired");
    if (!sameSecret(code.trim(), pairing.code)) {
      pairing.failures += 1;
      if (pairing.failures < MAX_FAILURES) return refuse(403, "wrong-code");
      this.end();
      return refuse(403, "expired");
    }
    this.end();
    this.starts = [];
    const theirs = (await publicKey(body.key)) ? (body.key as string) : null;
    const token = await this.deps.add(pairing.deviceId, pairing.name, theirs);
    this.deps.paired(pairing.name);
    // An older phone sends no key and is told none; everything else works as before.
    const key = theirs ? await this.deps.key?.() : undefined;
    return answer(key ? { token, key } : { token });
  }

  end(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.current) return;
    this.current = null;
    this.deps.show(null);
  }
}
