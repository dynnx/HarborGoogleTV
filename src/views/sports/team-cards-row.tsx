import { Suspense, useEffect, useState } from "react";
import { useT, useUiLanguage } from "@/lib/i18n";
import { getLeagueLabel, type SportsGame } from "@/lib/sports/espn";
import {
  lastResult,
  leagueOf,
  matchSides,
  nextFixture,
  outcomeFor,
  recentForm,
  type FavouriteTeam,
} from "@/lib/sports/favourites";
import { fetchTeamSummaryLine, type TeamSummaryLine } from "@/lib/sports/team-summary-line";
import { FormSquares } from "./form-squares";
import { EventLogo } from "./hub-cards";
import { SportsRail } from "./sports-rail";
import type { TeamIdentity } from "@/lib/sports/team-profile";
import { TeamProfileDialog, TeamProfileLink } from "./team-profile-link";
import { kickoffLabel, useTeamGames } from "./team-row";
import "./home-rows.css";

const MAX_TEAMS = 16;

/** One card for each followed team: where it stands, its form, the next game and the last one. */
export function TeamCardsRow({
  teams,
  board,
  onOpen,
}: {
  teams: FavouriteTeam[];
  board: SportsGame[];
  onOpen: (game: SportsGame) => void;
}) {
  const t = useT();
  // Held here, not in the card: unfollowing from the profile takes the card away.
  const [profile, setProfile] = useState<TeamIdentity | null>(null);
  return (
    <>
      {teams.length > 0 && (
        <SportsRail title={t("Teams you follow")} count={teams.length}>
          {teams.slice(0, MAX_TEAMS).map((team) => (
            <TeamCard
              key={`${team.leagueKey}:${team.id}`}
              team={team}
              board={board}
              onOpen={onOpen}
              onProfile={setProfile}
            />
          ))}
        </SportsRail>
      )}
      {profile && (
        <Suspense fallback={null}>
          <TeamProfileDialog team={profile} onClose={() => setProfile(null)} />
        </Suspense>
      )}
    </>
  );
}

function TeamCard({
  team,
  board,
  onOpen,
  onProfile,
}: {
  team: FavouriteTeam;
  board: SportsGame[];
  onOpen: (game: SportsGame) => void;
  onProfile: (team: TeamIdentity) => void;
}) {
  const t = useT();
  const locale = useUiLanguage();
  const league = leagueOf(team.leagueKey);
  const { games, loading } = useTeamGames(team, board);
  const [line, setLine] = useState<TeamSummaryLine | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchTeamSummaryLine(team.leagueKey, team.id, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setLine(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [team.leagueKey, team.id]);
  const next = nextFixture(games);
  const last = lastResult(games);
  const form = recentForm(games, team);
  const standing = [line?.record, line?.standing].filter(Boolean).join(" · ");
  return (
    <article className="sh-team-card">
      <TeamProfileLink
        className="sh-team-card-head"
        onOpen={onProfile}
        team={{
          id: team.id,
          name: team.name,
          logo: team.logo,
          league: league?.tag ?? team.leagueKey,
        }}
      >
        <EventLogo
          side={{ ...team, score: "", winner: false }}
          fallback={league?.logo}
          sport={team.group}
        />
        <span>
          <strong>{team.name}</strong>
          <small>{standing || (league ? getLeagueLabel(league) : "")}</small>
        </span>
      </TeamProfileLink>
      <FormSquares outcomes={form} />
      <span className="sh-team-card-games">
        {loading && !games.length ? (
          <span className="sh-team-card-loading" role="status" aria-label={t("Loading…")} />
        ) : !next && !last ? (
          <small>{t("No fixtures scheduled")}</small>
        ) : (
          [next, last].map(
            (game) =>
              game && (
                <TeamCardGame
                  key={game.id}
                  game={game}
                  team={team}
                  locale={locale}
                  onOpen={onOpen}
                />
              ),
          )
        )}
      </span>
    </article>
  );
}

function TeamCardGame({
  game,
  team,
  locale,
  onOpen,
}: {
  game: SportsGame;
  team: FavouriteTeam;
  locale: string;
  onOpen: (game: SportsGame) => void;
}) {
  const t = useT();
  const { own, opponent, atHome } = matchSides(game, team);
  const outcome = outcomeFor(game, team);
  const label = game.state === "in" ? t("Live") : game.state === "pre" ? t("Next") : t("Last");
  return (
    <button type="button" onClick={() => onOpen(game)}>
      <small className={game.state === "in" ? "sh-live" : ""}>{label}</small>
      <span>
        {atHome ? t("vs") : t("at")} {opponent.name || opponent.abbr}
      </span>
      <b data-outcome={outcome ?? undefined}>
        {game.state === "pre"
          ? kickoffLabel(game.startMs, locale)
          : `${own.score || "0"}–${opponent.score || "0"}`}
      </b>
    </button>
  );
}
