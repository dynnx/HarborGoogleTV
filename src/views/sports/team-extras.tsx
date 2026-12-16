import { useEffect, useState } from "react";
import { ArrowUpRight, Check, LoaderCircle, Plus } from "lucide-react";
import { useT, useUiLanguage } from "@/lib/i18n";
import { toggleFavouriteTeam, useFavourites } from "@/lib/sports/favourites";
import { hubLeague } from "@/lib/sports/hub-data";
import { fetchTeamInjuries, fetchTeamNews } from "@/lib/sports/team-extras";
import type { TeamIdentity } from "@/lib/sports/team-profile";
import { openUrl } from "@/lib/window";
import { InjuryList } from "./match-extras";
import "./team-extras.css";

export function FollowTeamButton({ team, logo }: { team: TeamIdentity; logo?: string }) {
  const t = useT();
  const fav = useFavourites();
  const league = hubLeague(team.league);
  if (!league || !team.id) return null;
  // A club keeps its id in every competition of its sport.
  const followed = fav.teams.find(
    (item) =>
      item.group === league.group &&
      (item.id === team.id || item.name.toLowerCase() === team.name.toLowerCase()),
  );
  return (
    <button
      type="button"
      className="sh-button sh-follow-team"
      aria-pressed={!!followed}
      onClick={() =>
        toggleFavouriteTeam(
          followed ?? {
            id: team.id,
            leagueKey: league.key,
            group: league.group,
            name: team.name,
            abbr: "",
            logo: logo || team.logo || "",
          },
        )
      }
    >
      {followed ? <Check size={16} /> : <Plus size={16} />}
      {followed ? t("Following") : t("Follow")}
    </button>
  );
}

function useTeamList<T>(
  team: TeamIdentity,
  load: (team: TeamIdentity, signal: AbortSignal) => Promise<T[]>,
) {
  const [state, setState] = useState<{ items: T[]; status: "loading" | "ready" | "failed" }>({
    items: [],
    status: "loading",
  });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ items: [], status: "loading" });
    load(team, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setState({ items, status: "ready" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ items: [], status: "failed" });
      });
    return () => controller.abort();
  }, [team.id, team.league, retry]);
  return { ...state, retry: () => setRetry((n) => n + 1) };
}

function ListState({
  status,
  empty,
  onRetry,
}: {
  status: "loading" | "ready" | "failed";
  empty: string;
  onRetry: () => void;
}) {
  const t = useT();
  if (status === "loading")
    return (
      <div className="sh-team-profile-loading" role="status">
        <LoaderCircle size={20} />
        {t("Loading team details…")}
      </div>
    );
  if (status === "failed")
    return (
      <div className="sh-team-profile-note">
        <span>{t("Team details could not be loaded.")}</span>
        <button className="sh-button" onClick={onRetry}>
          {t("Retry")}
        </button>
      </div>
    );
  return <p className="sh-team-profile-empty">{empty}</p>;
}

export function TeamInjuries({ team }: { team: TeamIdentity }) {
  const t = useT();
  const { items, status, retry } = useTeamList(team, fetchTeamInjuries);
  if (items.length) return <InjuryList injuries={items} />;
  return (
    <ListState
      status={status}
      empty={t("No injuries are listed by this source.")}
      onRetry={retry}
    />
  );
}

export function TeamNews({ team }: { team: TeamIdentity }) {
  const t = useT();
  const locale = useUiLanguage();
  const { items, status, retry } = useTeamList(team, fetchTeamNews);
  if (!items.length)
    return <ListState status={status} empty={t("No news from this source.")} onRetry={retry} />;
  return (
    <div className="sh-team-news">
      {items.map((article) => (
        <button key={article.id} type="button" onClick={() => openUrl(article.url)}>
          {article.image && <img src={article.image} alt="" loading="lazy" />}
          <span>
            <strong>{article.headline}</strong>
            {article.summary && <small>{article.summary}</small>}
            <small>
              ESPN
              {article.published > 0 &&
                ` · ${new Date(article.published).toLocaleDateString(locale, {
                  month: "short",
                  day: "numeric",
                })}`}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </button>
      ))}
    </div>
  );
}
