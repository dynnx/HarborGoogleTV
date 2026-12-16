import { useMemo } from "react";
import { Row } from "@/components/row";
import { MangaContinue } from "@/views/manga/manga-continue";
import { setMangaReadIntent } from "@/lib/manga/read-intent";
import { CALENDAR_SOURCE } from "@/lib/sports/calendar-sports";
import type { SportsGame } from "@/lib/sports/espn-types";
import { hubLeague } from "@/lib/sports/hub-data";
import { gameKey } from "@/lib/sports/hub-cache";
import { useViewActions } from "@/lib/view";
import { HubCard } from "@/views/sports/hub-cards";
import { useHomeSports } from "./hooks/use-home-sports";
import "@/views/sports/hub.css";

/** Live and coming games of the teams and sports picked in Sports. Nothing at all without any. */
export function HomeSportsRow({ title }: { title: string }) {
  const { games } = useHomeSports(true);
  const { openMatchDetail } = useViewActions();
  const open = (game: SportsGame) => {
    // The same split as the Sports page: an event with many contests, or two sides.
    const event =
      ["thesportsdb-hub", CALENDAR_SOURCE, "opendota"].includes(game.source ?? "") ||
      ["combat", "motorsport", "golf"].includes(hubLeague(game.league)?.group || "");
    if (!event) return openMatchDetail(game);
    openMatchDetail(
      game,
      games.filter((one) => one.league === game.league && one.context?.id === game.context?.id),
    );
  };
  const shown = useMemo(() => games.slice(0, 20), [games]);
  if (shown.length === 0) return null;
  return (
    <div className="sports-hub-row">
      <Row title={title} min={290} scrollKey="home:home-sports">
        {shown.map((game) => (
          <HubCard key={gameKey(game)} game={game} onOpen={open} />
        ))}
      </Row>
    </div>
  );
}

export function HomeMangaRow({ title }: { title: string }) {
  const { openManga } = useViewActions();
  return (
    <MangaContinue
      title={title}
      onResume={(entry) => {
        setMangaReadIntent(entry);
        openManga(entry.id);
      }}
      onOpen={openManga}
    />
  );
}
