import { useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import {
  followsEsportsTeam,
  withEsportsTeamToggled,
  type FollowedEsportsTeam,
} from "@/lib/sports/esports-followed-teams";
import { esportsGame } from "@/lib/sports/esports-catalog";
import type { EsportsGameId } from "@/lib/sports/esports-feeds";
import { matchesTeamSearch } from "@/lib/sports/search-text";
import { useEsportsTeamChoices } from "./use-esports-team-choices";

/** The teams of one esports game, or any other team by name: the name is what identifies a team. */
export function PersonalizeEsportsTeams({
  game,
  teams,
  onTeams,
}: {
  game: EsportsGameId;
  teams: FollowedEsportsTeam[];
  onTeams: (teams: FollowedEsportsTeam[]) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const { teams: choices, loading } = useEsportsTeamChoices(game);
  // A team followed by name stays visible and can be taken off again.
  const listed = [
    ...teams.filter((team) => team.game === game && !followsEsportsTeam(choices, team)),
    ...choices,
  ];
  const typed = query.trim();
  const shown = listed.filter((team) =>
    matchesTeamSearch({ name: team.name, shortName: team.name, abbr: "" }, query),
  );
  const custom: FollowedEsportsTeam = { game, id: "", name: typed, logo: "" };
  const canAdd = typed.length > 1 && !followsEsportsTeam(listed, custom);
  return (
    <>
      <label className="sh-search">
        <Search size={18} />
        <input
          placeholder={t("Search teams, or type any team's name")}
          aria-label={t("Search teams")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {loading && !shown.length && !canAdd && <p role="status">{t("Loading teams…")}</p>}
      <div className="sh-team-grid" aria-label={esportsGame(game)?.name} role="group">
        {shown.map((team) => {
          const on = followsEsportsTeam(teams, team);
          return (
            <button
              key={`${team.game}:${team.name}`}
              aria-pressed={on}
              onClick={() => onTeams(withEsportsTeamToggled(teams, team))}
            >
              <EsportsTeamBadge team={team} />
              <span>{team.name}</span>
              <span className="sh-check">{on && <Check size={16} />}</span>
            </button>
          );
        })}
        {canAdd && (
          <button
            onClick={() => {
              onTeams(withEsportsTeamToggled(teams, custom));
              setQuery("");
            }}
          >
            <span className="sh-team-badge-fallback" aria-hidden="true">
              <Plus size={16} />
            </span>
            <span>{t("Follow “{name}”", { name: typed })}</span>
          </button>
        )}
      </div>
    </>
  );
}

function EsportsTeamBadge({ team }: { team: FollowedEsportsTeam }) {
  const [failed, setFailed] = useState(false);
  if (team.logo && !failed)
    return <img src={team.logo} loading="lazy" alt="" onError={() => setFailed(true)} />;
  return (
    <span className="sh-team-badge-fallback" aria-hidden="true">
      {team.name.replace(/^team\s+/i, "").slice(0, 3)}
    </span>
  );
}
