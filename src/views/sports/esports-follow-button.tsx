import { useSyncExternalStore } from "react";
import { Check, Plus } from "lucide-react";
import { useT } from "@/lib/i18n";
import {
  followsEsportsTeam,
  readFollowedEsportsTeams,
  subscribeFollowedEsportsTeams,
  toggleFollowedEsportsTeam,
  type FollowedEsportsTeam,
} from "@/lib/sports/esports-followed-teams";

export function useFollowedEsportsTeams() {
  return useSyncExternalStore(subscribeFollowedEsportsTeams, readFollowedEsportsTeams);
}

export function EsportsFollowButton({
  team,
  compact = false,
}: {
  team: FollowedEsportsTeam;
  compact?: boolean;
}) {
  const t = useT();
  const followed = followsEsportsTeam(useFollowedEsportsTeams(), team);
  const label = followed ? t("Following") : t("Follow");
  const Icon = followed ? Check : Plus;
  return (
    <button
      type="button"
      className={compact ? "sh-icon" : "sh-button"}
      aria-pressed={followed}
      aria-label={compact ? `${label} · ${team.name}` : undefined}
      onClick={() => toggleFollowedEsportsTeam(team)}
    >
      <Icon size={16} />
      {!compact && label}
    </button>
  );
}
