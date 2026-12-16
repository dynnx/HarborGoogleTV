import { riotLiveStatsWindowUrl, type RiotVod } from "./esports-riot-api";

// One League of Legends game from Riot's public live stats feed, which runs about a minute behind.

export type LolPlayer = {
  id: number;
  name: string;
  champion: string;
  role: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  creeps: number;
  gold: number;
};
export type LolSide = {
  teamId: string;
  kills: number;
  gold: number;
  towers: number;
  dragons: number;
  barons: number;
  players: LolPlayer[];
};
export type LolGame = {
  finished: boolean;
  /** The Data Dragon version that has this patch's champion pictures. */
  artVersion: string;
  blue: LolSide;
  red: LolSide;
};

const count = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** `first` carries who plays what; the numbers come from the last frame of `latest`. */
export function parseLolGame(first: any, latest: any = first): LolGame | null {
  const frame = Array.isArray(latest?.frames) ? latest.frames.at(-1) : null;
  const meta = first?.gameMetadata;
  if (!frame || !meta) return null;
  const side = (key: "blue" | "red"): LolSide => {
    const now = frame[`${key}Team`] ?? {};
    const who = meta[`${key}TeamMetadata`] ?? {};
    const stats = new Map<number, any>(
      (now.participants ?? []).map((row: any) => [count(row.participantId), row]),
    );
    return {
      teamId: String(who.esportsTeamId ?? ""),
      kills: count(now.totalKills),
      gold: count(now.totalGold),
      towers: count(now.towers),
      dragons: Array.isArray(now.dragons) ? now.dragons.length : 0,
      barons: count(now.barons),
      players: (who.participantMetadata ?? []).map((person: any) => {
        const id = count(person.participantId);
        const row = stats.get(id) ?? {};
        return {
          id,
          name: String(person.summonerName ?? ""),
          champion: String(person.championId ?? ""),
          role: String(person.role ?? ""),
          level: count(row.level),
          kills: count(row.kills),
          deaths: count(row.deaths),
          assists: count(row.assists),
          creeps: count(row.creepScore),
          gold: count(row.totalGold),
        };
      }),
    };
  };
  const blue = side("blue");
  const red = side("red");
  // Before the first minion dies the feed sends zeros, which would read as a real score.
  if (!blue.players.length || !red.players.length || blue.gold + red.gold <= 0) return null;
  const [major, minor] = String(meta.patchVersion ?? "").split(".");
  return {
    finished: frame.gameState === "finished",
    artVersion: major && minor ? `${major}.${minor}.1` : "",
    blue,
    red,
  };
}

/** The feed wants times on a ten second mark, and answers a time past the end with the last moment. */
export function latestWindowTime(firstFrame: string, now = Date.now()): string | null {
  const start = Date.parse(firstFrame);
  if (!Number.isFinite(start)) return null;
  const at = Math.min(start + 95 * 60_000, now - 60_000);
  return new Date(Math.floor(at / 10_000) * 10_000).toISOString();
}

export async function fetchLolGame(
  gameId: string,
  signal: AbortSignal,
  read: (url: string) => Promise<unknown>,
): Promise<LolGame | null> {
  const first: any = await read(riotLiveStatsWindowUrl(gameId));
  signal.throwIfAborted();
  const at = latestWindowTime(first?.frames?.[0]?.rfc460Timestamp);
  const latest: any = at ? await read(riotLiveStatsWindowUrl(gameId, at)).catch(() => null) : null;
  return parseLolGame(first, latest?.frames?.length ? latest : first);
}

/** One recording of each game: your language, else English, else whatever there is. */
export function preferredVods(vods: RiotVod[], language: string): RiotVod[] {
  const score = (vod: RiotVod) =>
    (vod.locale.slice(0, 2) === language.slice(0, 2)
      ? 0
      : vod.locale === "en-US"
        ? 1
        : vod.locale.startsWith("en")
          ? 2
          : 3) + (vod.platform === "youtube" ? 0 : 0.5);
  const best = new Map<string, RiotVod>();
  for (const vod of [...vods].sort((a, b) => score(a) - score(b)))
    if (!best.has(vod.gameId)) best.set(vod.gameId, vod);
  return [...best.values()].sort((a, b) => a.gameNumber - b.gameNumber);
}
