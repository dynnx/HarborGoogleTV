import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { useT, useUiLanguage } from "@/lib/i18n";
import { openUrl } from "@/lib/window";
import { lolChampionArt } from "@/lib/sports/esports-event-media";
import { requestEsportsJson, type EsportsMatch } from "@/lib/sports/esports-feeds";
import { fetchRiotEventDetails, type RiotVod } from "@/lib/sports/esports-riot-api";
import {
  fetchLolGame,
  preferredVods,
  type LolGame,
  type LolSide,
} from "@/lib/sports/esports-lol-stats";
import type { EsportsStream } from "@/lib/sports/esports-streams";
import { EsportsImage } from "./esports-image";
import "./esports-riot-games.css";

const REFRESH_MS = 30_000;

/** The games of a Riot series: a replay of each, and for League of Legends the numbers behind it. */
export function EsportsRiotGames({
  match,
  onWatch,
}: {
  match: EsportsMatch;
  onWatch: (stream: EsportsStream) => void;
}) {
  const t = useT();
  const language = useUiLanguage();
  const title = match.game === "lol" ? "lol" : "valorant";
  const [data, setData] = useState<{ vods: RiotVod[]; gameIds: string[] } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const played = match.teams.reduce((sum, team) => sum + (team.score ?? 0), 0);
  useEffect(() => {
    if (match.state === "upcoming") return;
    const controller = new AbortController();
    setData(null);
    fetchRiotEventDetails(title, match.id, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch(() => {
        // The match page stands without it.
      });
    return () => controller.abort();
  }, [title, match.id, match.state, played]);
  const vods = useMemo(() => preferredVods(data?.vods ?? [], language), [data, language]);
  if (!data || match.state === "upcoming") return null;
  // A series lists every game it might need; only those played have anything to show.
  const games = data.gameIds
    .slice(0, played + (match.state === "live" ? 1 : 0) || vods.length)
    .map((id, index) => ({ id, number: index + 1, vod: vods.find((vod) => vod.gameId === id) }));
  if (!games.length || (title === "valorant" && !vods.length)) return null;
  const game = games.find((item) => item.number === picked) ?? games[games.length - 1];
  const vod = game.vod;
  return (
    <section className="erg-games">
      <div className="ea-directory-heading">
        <strong>{t("Games")}</strong>
        <span>Riot Games</span>
      </div>
      <div className="erg-tabs" role="group" aria-label={t("Games")}>
        {games.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === game.id}
            onClick={() => setPicked(item.number)}
          >
            {t("Game {n}", { n: item.number })}
          </button>
        ))}
        {vod && (
          <button
            type="button"
            className="sh-button"
            onClick={() =>
              vod.platform === "youtube"
                ? onWatch({
                    title: `${match.teams[0].name} vs ${match.teams[1].name} · ${t("Game {n}", { n: game.number })}`,
                    url: vod.url,
                    platform: "youtube",
                  })
                : openUrl(vod.url)
            }
          >
            <Play size={15} />
            {t("Watch replay")}
            {vod.platform !== "youtube" && <ExternalLink size={13} />}
          </button>
        )}
      </div>
      {title === "lol" && <LolStats key={game.id} gameId={game.id} match={match} />}
    </section>
  );
}

function LolStats({ gameId, match }: { gameId: string; match: EsportsMatch }) {
  const t = useT();
  const [game, setGame] = useState<LolGame | null>(null);
  const [loading, setLoading] = useState(true);
  const live = match.state === "live";
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchLolGame(gameId, controller.signal, (url) =>
        requestEsportsJson(url, live ? 15_000 : 3_600_000, { signal: controller.signal }),
      )
        .then((value) => {
          if (!controller.signal.aborted && value) setGame(value);
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    void load();
    const timer = live
      ? setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS)
      : undefined;
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [gameId, live]);
  if (!game)
    return (
      <p className="ea-feed-health" role="status">
        {loading ? t("Loading…") : t("No statistics were published for this game.")}
      </p>
    );
  return (
    <>
      <div className="erg-sides">
        <LolTeam side={game.blue} match={match} version={game.artVersion} />
        <LolTeam side={game.red} match={match} version={game.artVersion} />
      </div>
      {!game.finished && <p className="erg-note">{t("Updated about a minute behind play.")}</p>}
    </>
  );
}

const thousands = (gold: number) => `${(gold / 1000).toFixed(1)}k`;

function LolTeam({
  side,
  match,
  version,
}: {
  side: LolSide;
  match: EsportsMatch;
  version: string;
}) {
  const t = useT();
  // The schedule may know a team only by its code, which is how the feed starts each player's name.
  const code = side.players[0]?.name.split(" ")[0].toLowerCase();
  const team = match.teams.find((item) => item.id === side.teamId || item.id === code);
  return (
    <div className="erg-side">
      <header>
        <EsportsImage src={team?.logo} name={team?.name ?? ""} />
        <strong>{team?.name}</strong>
        <b>{side.kills}</b>
      </header>
      <dl>
        {(
          [
            [t("Gold"), thousands(side.gold)],
            [t("Towers"), side.towers],
            [t("Dragons"), side.dragons],
            [t("Barons"), side.barons],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <ul>
        {side.players.map((player) => {
          const art = lolChampionArt(player.champion, "square", version || undefined);
          return (
            <li key={player.id}>
              <EsportsImage src={art.url} fallback={art.fallback} name={player.champion} />
              <span>
                <strong>{player.name}</strong>
                <small>
                  {player.champion} · {t("Level {n}", { n: player.level })}
                </small>
              </span>
              <span className="erg-numbers">
                <b>
                  {player.kills}/{player.deaths}/{player.assists}
                </b>
                <small>
                  {player.creeps} CS · {thousands(player.gold)}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
