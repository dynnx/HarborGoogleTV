import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import { useT, useUiLanguage } from "@/lib/i18n";
import { openUrl } from "@/lib/window";
import { ESPORTS_GAMES } from "@/lib/sports/esports-catalog";
import type { EsportsGameId, EsportsMatch, EsportsTeam } from "@/lib/sports/esports-feeds";
import type { EsportsRankedTeam } from "@/lib/sports/esports-rankings";
import { esportsTeamKey } from "@/lib/sports/esports-followed-teams";
import {
  fetchPowerRanking,
  POWER_RANKED_GAMES,
  type PowerRankedGame,
  type PowerRankedTeam,
  type PowerRanking,
} from "@/lib/sports/esports-power-rankings";
import { EsportsFollowButton, useFollowedEsportsTeams } from "./esports-follow-button";
import { EsportsImage } from "./esports-image";
import type { EsportsTeamSelection } from "./esports-team-dialog";
import "./esports-power-rankings.css";

const PREVIEW = 10;

/** World rankings. Every game at once shows its first ten; a chosen game shows them all. */
export function EsportsPowerRankings({
  selected,
  matches,
  csTeams = [],
  onTeam,
}: {
  selected: string;
  matches: EsportsMatch[];
  /** Counter-Strike teams another source already loaded; Valve's table has names only. */
  csTeams?: EsportsRankedTeam[];
  onTeam: (selection: EsportsTeamSelection) => void;
}) {
  const t = useT();
  const followed = useFollowedEsportsTeams();
  const games = POWER_RANKED_GAMES.filter((game) => selected === "all" || selected === game);
  // The schedule knows the crest and the id its own team page needs.
  const teams = useMemo(() => {
    const found = new Map<string, EsportsTeam>();
    const add = (game: string, team: EsportsTeam) => {
      const key = `${game}:${esportsTeamKey(team.name)}`;
      if (!found.get(key)?.logo) found.set(key, team);
    };
    for (const { id, name, logo } of csTeams) add("cs2", { id, name, logo });
    for (const match of matches) match.teams.forEach((team) => add(match.game, team));
    return found;
  }, [matches, csTeams]);
  const known = (game: string, name: string) => teams.get(`${game}:${esportsTeamKey(name)}`);
  const open = (game: EsportsGameId, team: { id: string; name: string; logo: string }) =>
    onTeam({
      game,
      team: known(game, team.name) ?? { id: team.id, name: team.name, logo: team.logo },
    });
  const mine = followed.filter((team) => selected === "all" || selected === team.game);
  return (
    <>
      {mine.length > 0 && (
        <section className="epr-followed">
          <h3>{t("Teams you follow")}</h3>
          <div>
            {mine.map((team) => (
              <span key={`${team.game}:${team.name}`}>
                <button
                  type="button"
                  className="ea-team-link"
                  onClick={() => open(team.game, team)}
                >
                  <EsportsImage
                    src={team.logo || known(team.game, team.name)?.logo}
                    name={team.name}
                  />
                  <strong>{team.name}</strong>
                  <small>{ESPORTS_GAMES.find((game) => game.id === team.game)?.shortName}</small>
                </button>
                <EsportsFollowButton team={team} compact />
              </span>
            ))}
          </div>
        </section>
      )}
      {games.length ? (
        <div className={games.length > 1 ? "epr-grid" : undefined}>
          {games.map((game) => (
            <RankingTable
              key={game}
              game={game}
              preview={games.length > 1}
              logoOf={(team) => team.logo || known(game, team.name)?.logo || ""}
              onOpen={(team) => open(game, team)}
            />
          ))}
        </div>
      ) : (
        <p className="ea-feed-health">{t("No world ranking is published for this game.")}</p>
      )}
    </>
  );
}

function RankingTable({
  game,
  preview,
  logoOf,
  onOpen,
}: {
  game: PowerRankedGame;
  preview: boolean;
  logoOf: (team: PowerRankedTeam) => string;
  onOpen: (team: PowerRankedTeam) => void;
}) {
  const t = useT();
  const locale = useUiLanguage();
  const [ranking, setRanking] = useState<PowerRanking | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    fetchPowerRanking(game).then(
      (value) => active && setRanking(value),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [game, retry]);
  const name = ESPORTS_GAMES.find((item) => item.id === game)?.name;
  return (
    <section className="epr-table">
      <div className="ea-directory-heading">
        <strong>{name}</strong>
        {ranking && (
          <button className="ea-source-link" onClick={() => openUrl(ranking.sourceUrl)}>
            {ranking.sourceName}
            {ranking.updatedAt > 0 &&
              ` · ${new Date(ranking.updatedAt).toLocaleDateString(locale, {
                month: "short",
                day: "numeric",
              })}`}
            <ExternalLink size={13} />
          </button>
        )}
      </div>
      {failed ? (
        <div className="ea-feed-health" role="status">
          <span>{t("Rankings are temporarily unavailable.")}</span>
          <button className="sh-button" onClick={() => setRetry((value) => value + 1)}>
            {t("Retry")}
          </button>
        </div>
      ) : !ranking ? (
        <p className="ea-feed-health" role="status">
          {t("Loading…")}
        </p>
      ) : (
        <ol>
          {ranking.teams.slice(0, preview ? PREVIEW : undefined).map((team) => (
            <li key={`${team.rank}:${team.id}`}>
              <span className="epr-rank">
                {team.rank}
                <Movement change={team.change} />
              </span>
              <button type="button" className="epr-team" onClick={() => onOpen(team)}>
                <EsportsImage src={logoOf(team)} name={team.name} />
                <span>
                  <strong>{team.name}</strong>
                  <small>
                    {[
                      team.region || (preview ? "" : team.roster.join(", ")),
                      team.wins !== undefined && team.losses !== undefined
                        ? `${team.wins} ${t("W")} · ${team.losses} ${t("L")}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </button>
              <b>{team.points.toLocaleString(locale)}</b>
              <EsportsFollowButton
                compact
                team={{ game, id: team.id, name: team.name, logo: logoOf(team) }}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Movement({ change }: { change?: number }) {
  if (!change) return null;
  const Icon = change > 0 ? ArrowUp : ArrowDown;
  return (
    <small data-up={change > 0}>
      <Icon size={10} />
      {Math.abs(change)}
    </small>
  );
}
