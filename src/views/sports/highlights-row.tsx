import { Play } from "@/components/icons/play-filled";
import { useT } from "@/lib/i18n";
import { clipLength, type SportsClip } from "@/lib/sports/clips";
import { getLeagueLabel } from "@/lib/sports/espn";
import type { FavouriteTeam } from "@/lib/sports/favourites";
import { hubLeague } from "@/lib/sports/hub-data";
import { useView } from "@/lib/view";
import { SportsRail } from "./sports-rail";
import { useSportsClips } from "./use-clips";
import "./home-rows.css";

export function HighlightsRow({
  leagueKeys,
  teams,
  onlyMine,
  active,
  refresh,
}: {
  leagueKeys: readonly string[];
  teams: readonly FavouriteTeam[];
  onlyMine: boolean;
  active: boolean;
  refresh: number;
}) {
  const t = useT();
  const { openPlayer } = useView();
  const clips = useSportsClips(leagueKeys, teams, onlyMine, active, refresh);
  if (!clips.length) return null;
  const play = (clip: SportsClip) =>
    openPlayer({
      meta: {
        // The "vod:" space keeps a two-minute clip out of Continue Watching and history.
        id: `vod:espn-clip:${clip.id}`,
        type: "tv",
        name: clip.headline,
        poster: clip.image || undefined,
        background: clip.image || undefined,
      },
      url: clip.url,
      title: clip.headline,
      subtitle: "ESPN",
      isLive: false,
      suppressCloudSync: true,
      startFromZero: true,
    });
  return (
    <SportsRail
      title={t("Highlights for you")}
      description={t("From the leagues you picked. Video by ESPN.")}
      count={clips.length}
    >
      {clips.map((clip) => {
        const league = hubLeague(clip.league);
        return (
          <button
            key={clip.id}
            type="button"
            className="sh-clip"
            onClick={() => play(clip)}
            aria-label={`${t("Play")} · ${clip.headline}`}
          >
            <span className="sh-clip-art">
              {clip.image && <img src={clip.image} alt="" loading="lazy" draggable={false} />}
              <span className="sh-clip-play">
                <Play size={18} />
              </span>
              {clip.seconds > 0 && <b>{clipLength(clip.seconds)}</b>}
            </span>
            <strong>{clip.headline}</strong>
            <small>{league ? getLeagueLabel(league) : clip.league}</small>
          </button>
        );
      })}
    </SportsRail>
  );
}
