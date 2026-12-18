import { controlCommand, type LinkControl } from "./control";
import { publicArtwork, stateAnswer, type LinkMonitor } from "./monitor";
import type { LinkPairing } from "./pairing";
import { SYNC_BODY_MAX } from "./sync";
import {
  answer,
  cleanNumber,
  cleanText,
  refuse,
  type LinkAnswer,
  type LinkDevice,
  type LinkRequest,
} from "./types";

export type LinkOpen = {
  type: "movie" | "series" | "anime";
  id: string;
  title: string;
  poster: string | null;
  season: number | null;
  episode: number | null;
  position: number | null;
};

export type LinkGate = "open" | "profile" | "kids";

export type LinkRouterDeps = {
  info: () => { id: string; name: string };
  pairing: Pick<LinkPairing, "start" | "finish">;
  device: (token: string) => Promise<LinkDevice | null>;
  monitor: LinkMonitor;
  control: LinkControl;
  gate: () => LinkGate;
  open: (request: LinkOpen) => void;
  manga: {
    sync: (body: Record<string, unknown>) => Record<string, unknown>;
    open: (body: Record<string, unknown>) => boolean;
    install: (addresses: string[]) => Promise<Record<string, unknown>>;
  };
  /** Merges what a phone holds with what is held here. */
  sync: (body: Record<string, unknown>, device: LinkDevice) => LinkAnswer;
  /** The sealed half: channel lists and keys. */
  vault: {
    offer: (device: LinkDevice) => Promise<string>;
    answer: (
      body: Record<string, unknown>,
      device: LinkDevice,
      token: string,
    ) => Promise<LinkAnswer>;
  };
  /** What messages to the phone call this device. */
  place?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const PREFIX = "/remote/v1";
const MAX_WAIT_S = 25;
const POLLS_PER_DEVICE = 3;
const TYPES = ["movie", "series", "anime"];

/** "tt0903747:2:5" names an episode; "kitsu:1376:5" counts them without seasons. */
export function episodeOf(videoId: string | null): { season: number; episode: number } | null {
  if (!videoId) return null;
  const flat = /^(?:kitsu|mal|anilist|anidb):\d+:(\d+)$/.exec(videoId);
  if (flat) return { season: 1, episode: Number(flat[1]) };
  const full = /^.+:(\d+):(\d+)$/.exec(videoId);
  return full ? { season: Number(full[1]), episode: Number(full[2]) } : null;
}

/** Harbor on a phone or an Apple TV writes "tmdb:603"; here the number alone says too little. */
export function titleIdHere(id: string, type: LinkOpen["type"], episode: boolean): string {
  const bare = /^tmdb:(\d+)$/.exec(id);
  if (!bare) return id;
  return `tmdb:${type === "series" || episode ? "tv" : "movie"}:${bare[1]}`;
}

function token(request: LinkRequest): string {
  return /^bearer\s+(\S+)$/i.exec(request.authorization.trim())?.[1] ?? "";
}

/** Decides what a request from an iPhone may do. The protocol is the Apple TV app's. */
export function createLinkRouter(deps: LinkRouterDeps) {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = deps.now ?? Date.now;
  const place = deps.place ?? "TV";
  const polls = new Map<string, symbol[]>();
  let stopped = false;

  const state = async (request: LinkRequest, device: LinkDevice): Promise<LinkAnswer> => {
    const query = new URLSearchParams(request.query);
    const wait = Math.min(MAX_WAIT_S, Math.max(0, Number(query.get("wait")) || 0));
    const since = query.get("since");
    if (since === null || Number(since) !== deps.monitor.revision() || wait === 0)
      return stateAnswer(deps.monitor);
    // A phone that lost its connection asks again; its oldest request gives way
    // instead of holding a socket.
    const poll = Symbol("poll");
    polls.set(device.id, [...(polls.get(device.id) ?? []), poll].slice(-POLLS_PER_DEVICE));
    const until = now() + wait * 1000;
    while (!stopped && now() < until && polls.get(device.id)?.includes(poll)) {
      await sleep(150);
      if (deps.monitor.revision() !== Number(since)) break;
    }
    polls.set(
      device.id,
      (polls.get(device.id) ?? []).filter((p) => p !== poll),
    );
    if (stopped) return refuse(503, "off");
    // Forgotten on the television while waiting.
    if (!(await deps.device(token(request)))) return refuse(401, "pair");
    return stateAnswer(deps.monitor);
  };

  const command = async (body: Record<string, unknown>): Promise<LinkAnswer> => {
    if (typeof body.command !== "string") return refuse(400, "command");
    const pressed = controlCommand(deps.control, body.command, body);
    // Answered at once: the next press waits for this one.
    if (pressed !== "other") return pressed ?? stateAnswer(deps.monitor);
    const before = deps.monitor.revision();
    const problem = await deps.monitor.perform(
      body.command,
      cleanNumber(body.value),
      typeof body.id === "string" ? body.id : null,
    );
    if (problem) return problem;
    // The player answers a moment later; give it that, so the reply shows the result.
    for (let i = 0; i < 5 && deps.monitor.revision() === before; i++) await sleep(60);
    return stateAnswer(deps.monitor);
  };

  const gated = (kids: string): LinkAnswer | null => {
    const gate = deps.gate();
    if (gate === "profile")
      return refuse(409, "profile", `Choose a profile on the ${place} first.`);
    return gate === "kids" ? refuse(403, "kids", kids) : null;
  };

  const open = (body: Record<string, unknown>): LinkAnswer => {
    const id = cleanText(body.id, 200);
    if (!id || typeof body.type !== "string" || !TYPES.includes(body.type))
      return refuse(400, "invalid", "Only films and shows can be opened.");
    // Nothing here knows what suits a child.
    const closed = gated(
      `The ${place} is on a kids profile, which doesn't open titles sent to it.`,
    );
    if (closed) return closed;
    const at = episodeOf(cleanText(body.videoId, 300));
    const position = cleanNumber(body.position);
    const type = body.type as LinkOpen["type"];
    deps.open({
      type,
      id: titleIdHere(id, type, at !== null),
      title: cleanText(body.name, 200) ?? "",
      poster: publicArtwork(body.poster),
      season: at?.season ?? null,
      episode: at?.episode ?? null,
      position: position !== null && position > 0 ? position : null,
    });
    return answer({ accepted: true }, 202);
  };

  const manga = async (action: string, body: Record<string, unknown>): Promise<LinkAnswer> => {
    const closed = gated(
      `The ${place} is on a kids profile, which doesn't take manga from an iPhone.`,
    );
    if (closed) return closed;
    if (action === "sync") return answer(deps.manga.sync(body));
    if (action === "open")
      return deps.manga.open(body)
        ? answer({ accepted: true }, 202)
        : refuse(400, "invalid", `The ${place} can't look that title up.`);
    const urls = (Array.isArray(body.urls) ? body.urls : []).flatMap(
      (url) => cleanText(url, 1000) ?? [],
    );
    if (urls.length === 0) return refuse(400, "invalid", "There is nothing to install.");
    return answer(await deps.manga.install(urls.slice(0, 12)));
  };

  const syncRefused = (request: LinkRequest, device: LinkDevice): LinkAnswer | null => {
    if (request.body.length > SYNC_BODY_MAX) return refuse(413, "too-large");
    const closed = gated(`The ${place} is on a kids profile, which is not kept in sync.`);
    if (closed) return closed;
    return device.sync === false ? refuse(403, "sync-off") : null;
  };

  const vault = async (
    request: LinkRequest,
    body: Record<string, unknown>,
    device: LinkDevice,
  ): Promise<LinkAnswer> => {
    if (!device.key) return refuse(403, "key");
    if (request.method === "GET") return answer({ pub: await deps.vault.offer(device) });
    return deps.vault.answer(body, device, token(request));
  };

  const route = async (request: LinkRequest): Promise<LinkAnswer> => {
    if (stopped) return refuse(503, "off");
    if (!request.path.startsWith(`${PREFIX}/`)) return refuse(404, "not-found");
    const path = request.path.slice(PREFIX.length);
    const reads = path === "/info" || path === "/state";
    const known =
      reads ||
      path === "/command" ||
      path === "/open" ||
      path === "/pair/start" ||
      path === "/pair/finish" ||
      path === "/manga/sync" ||
      path === "/manga/open" ||
      path === "/manga/extensions" ||
      path === "/sync";
    if (path === "/vault" && request.method !== "GET" && request.method !== "POST")
      return refuse(405, "method");
    if (known && request.method !== (reads ? "GET" : "POST")) return refuse(405, "method");
    if (path === "/info") return answer({ app: "HarborTV", api: 1, sync: 1, ...deps.info() });

    let body: Record<string, unknown> = {};
    if (request.method === "POST") {
      try {
        const parsed: unknown = JSON.parse(request.body);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
        body = parsed as Record<string, unknown>;
      } catch {
        return refuse(400, "bad-json");
      }
    }
    if (path === "/pair/start") return deps.pairing.start(body);
    if (path === "/pair/finish") return deps.pairing.finish(body);

    const device = await deps.device(token(request));
    if (!device) return refuse(401, "pair");
    if (path === "/state") return state(request, device);
    if (path === "/command") return command(body);
    if (path === "/open") return open(body);
    if (path === "/sync" || path === "/vault") {
      const refused = syncRefused(request, device);
      if (refused) return refused;
      return path === "/sync" ? deps.sync(body, device) : vault(request, body, device);
    }
    if (path.startsWith("/manga/") && known) return manga(path.slice("/manga/".length), body);
    return refuse(404, "not-found");
  };

  return {
    route,
    stop: () => {
      stopped = true;
    },
  };
}
