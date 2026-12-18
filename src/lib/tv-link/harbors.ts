import { getSecret, setSecret } from "@/lib/secret-store";
import type { PlayerSrc } from "@/lib/view";
import { linkId } from "./devices";
import { publicArtwork } from "./monitor";
import { askHarbor, findHarbors, type HarborAddress, type HarborAsk } from "./port";
import { cleanText, type LinkAnswer } from "./types";

/** The other side of the link: this Harbor as the one that sends a title to another. */

export type HarborKind = "appletv" | "googletv" | "mac" | "iphone";

export type Harbor = HarborAddress & { id: string; name: string; kind: HarborKind };

/** What another Harbor is told to play. Never an address, a source or a login. */
export type HarborPlay = {
  type: "movie" | "series" | "anime";
  id: string;
  name: string;
  poster?: string;
  videoId?: string;
  position?: number;
};

export type HarborProblem = "code" | "pair" | "other";
export type HarborResult = { ok: true } | { ok: false; problem: HarborProblem; message: string };

const TOKENS_KEY = "harbor.tvlink.harbors.v1";
const PREFIX = "/remote/v1";
const ANIME_ID = /^(?:kitsu|mal|anilist|anidb):\d+/;
const TITLE_ID = /^(?:tt\d+|tmdb:(?:(?:movie|tv|series):)?\d+)$/;

/** Harbor on an Apple TV was first and says no kind. */
function kindOf(kind: unknown): HarborKind {
  return kind === "googletv" || kind === "mac" || kind === "iphone" ? kind : "appletv";
}

/** What the network answered, without this device and without doubles. */
export function readHarbors(rows: unknown, ownId: string): Harbor[] {
  const found = new Map<string, Harbor>();
  for (const row of Array.isArray(rows) ? rows : []) {
    const r = row as Partial<Record<keyof Harbor, unknown>> | null;
    const id = cleanText(r?.id, 100);
    const host = cleanText(r?.host, 64);
    const port = Number(r?.port);
    if (!id || !host || id === ownId || !Number.isInteger(port) || port < 1 || port > 65535)
      continue;
    const kind = kindOf(r?.kind);
    found.set(id, { id, name: cleanText(r?.name, 60) ?? "Harbor", kind, host, port });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The title playing here as another Harbor can look it up, or null when it can't. */
export function harborPlay(src: PlayerSrc, position: number): HarborPlay | null {
  const { meta, episode } = src;
  if (src.isLive || src.officialBroadcast) return null;
  const poster = publicArtwork(meta.poster);
  const more = {
    name: meta.name || src.title,
    ...(poster ? { poster } : {}),
    ...(position > 1 ? { position: Math.floor(position) } : {}),
  };
  const anime = ANIME_ID.exec(meta.id)?.[0];
  if (anime) {
    if (!episode) return { type: "anime", id: anime, ...more };
    return { type: "anime", id: anime, videoId: `${anime}:${episode.episode}`, ...more };
  }
  // A local file or a title of one addon has a name of its own, but often an IMDb id too.
  const id = [src.imdbId, meta.id].find((one) => one && TITLE_ID.test(one));
  if (!id) return null;
  if (!episode) return meta.type === "series" ? null : { type: "movie", id, ...more };
  return { type: "series", id, videoId: `${id}:${episode.season}:${episode.episode}`, ...more };
}

type Network = {
  find: () => Promise<{ name: string; harbors: unknown }>;
  ask: (to: HarborAddress, ask: HarborAsk) => Promise<LinkAnswer>;
  id: () => string;
  read: () => string | null;
  save: (value: string) => void;
};

const network: Network = {
  find: findHarbors,
  ask: askHarbor,
  id: linkId,
  read: () => getSecret(TOKENS_KEY),
  save: (value) => setSecret(TOKENS_KEY, value),
};

const OFFLINE = "{name} isn't answering. Check that Harbor is open there.";

const PROBLEMS: Record<string, string> = {
  busy: "Another device is being paired with {name} right now. Try again in a moment.",
  "slow-down": "Too many tries. Wait a moment, then try again.",
  "wrong-code": "That code doesn't match.",
  expired: "That code ran out. Choose {name} again for a new one.",
  pair: "{name} asks for a new code.",
  off: OFFLINE,
};

/** Finds other Harbors at home, pairs with one once, and sends titles to it. */
export class HarborSender {
  private name = "Harbor";
  private readonly net: Network;

  constructor(net: Network = network) {
    this.net = net;
  }

  private tokens(): Record<string, string> {
    try {
      const raw: unknown = JSON.parse(this.net.read() ?? "{}");
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const kept = Object.entries(raw).filter(([, token]) => typeof token === "string" && token);
      return Object.fromEntries(kept) as Record<string, string>;
    } catch {
      return {};
    }
  }

  private keep(id: string, token: string | null): void {
    const { [id]: _, ...others } = this.tokens();
    this.net.save(JSON.stringify(token ? { ...others, [id]: token } : others));
  }

  paired(harbor: Pick<Harbor, "id">): boolean {
    return harbor.id in this.tokens();
  }

  async find(): Promise<Harbor[]> {
    const { name, harbors } = await this.net.find();
    this.name = cleanText(name, 40) ?? this.name;
    return readHarbors(harbors, this.net.id());
  }

  private async post(
    harbor: Harbor,
    path: string,
    body: Record<string, unknown>,
    token = "",
  ): Promise<{ given: LinkAnswer; result: HarborResult }> {
    let given: LinkAnswer;
    try {
      const ask = { method: "POST", path: PREFIX + path, token, body: JSON.stringify(body) };
      given = await this.net.ask(harbor, ask);
    } catch {
      given = { status: 503, body: { error: "off" } };
    }
    if (given.status >= 200 && given.status < 300) return { given, result: { ok: true } };
    const error = typeof given.body.error === "string" ? given.body.error : "";
    const message = PROBLEMS[error] ?? cleanText(given.body.message, 200) ?? OFFLINE;
    const problem = given.status === 401 ? "pair" : error === "wrong-code" ? "code" : "other";
    return { given, result: { ok: false, problem, message } };
  }

  /** Has the other Harbor show its code. */
  async askCode(harbor: Harbor): Promise<HarborResult> {
    const body = { deviceId: this.net.id(), deviceName: this.name };
    return (await this.post(harbor, "/pair/start", body)).result;
  }

  async enterCode(harbor: Harbor, code: string): Promise<HarborResult> {
    const body = { deviceId: this.net.id(), code };
    const { given, result } = await this.post(harbor, "/pair/finish", body);
    if (!result.ok) return result;
    const token = cleanText(given.body.token, 256);
    if (!token) return { ok: false, problem: "other", message: OFFLINE };
    this.keep(harbor.id, token);
    return result;
  }

  async play(harbor: Harbor, title: HarborPlay): Promise<HarborResult> {
    const token = this.tokens()[harbor.id];
    if (!token) return { ok: false, problem: "pair", message: PROBLEMS.pair };
    const { result } = await this.post(harbor, "/open", title, token);
    // Forgotten over there.
    if (!result.ok && result.problem === "pair") this.keep(harbor.id, null);
    return result;
  }
}

export const harborSender = new HarborSender();
