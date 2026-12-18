import { useEffect, useState } from "react";
import { CircleDot, MessageSquareText } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { SportsMatchDetail, SportsSide } from "@/lib/sports/espn-types";
import { loadLeagueFeed, type AtBat, type LeagueFeed, type PitchRow } from "@/lib/sports/league-feeds";
import { EventLogo } from "./hub-cards";
import { MatchDisclosure } from "./match-disclosure";
import "./match-extras.css";

const REFRESH_MS = 25_000;
const AT_ONCE = 60;

/** NHL and MLB feed sections. Show nothing at all when the feed is not available. */
export function LeagueFeedSections({ detail }: { detail: SportsMatchDetail }) {
  const league = detail.league.toUpperCase();
  const enabled = league === "NHL" || league === "MLB";
  const [feed, setFeed] = useState<LeagueFeed | null>(null);
  const live = detail.state === "in";
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const game = {
      league: detail.league,
      startMs: detail.startMs,
      dateOnly: detail.dateOnly,
      state: detail.state,
      home: { name: detail.home.name, abbr: detail.home.abbr },
      away: { name: detail.away.name, abbr: detail.away.abbr },
    };
    const run = () =>
      void loadLeagueFeed(game, controller.signal).then((next) => {
        if (!controller.signal.aborted && next) setFeed(next);
      });
    run();
    const timer = live ? setInterval(run, REFRESH_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [enabled, live, detail.league, detail.startMs, detail.dateOnly, detail.state, detail.home.name, detail.home.abbr, detail.away.name, detail.away.abbr]);
  if (!feed) return null;
  return feed.league === "NHL" ? (
    <NhlPlays feed={feed} home={detail.home} away={detail.away} />
  ) : (
    <MlbSections feed={feed} home={detail.home} away={detail.away} />
  );
}

function Note({ children }: { children: string }) {
  return <p className="mx-note">{children}</p>;
}

function NhlPlays({ feed, home, away }: { feed: LeagueFeed; home: SportsSide; away: SportsSide }) {
  const t = useT();
  const [limit, setLimit] = useState(AT_ONCE);
  return (
    <MatchDisclosure title={t("Play-by-play (NHL feed)")} icon={MessageSquareText} count={String(feed.plays.length)}>
      <ul className="mx-list">
        {feed.plays.slice(0, limit).map((play) => (
          <li key={play.id}>
            {play.side && <EventLogo side={play.side === "home" ? home : away} />}
            <span>
              {play.key ? <strong>{play.text}</strong> : play.text}
              <small>{play.time}</small>
            </span>
          </li>
        ))}
      </ul>
      {feed.plays.length > limit && (
        <div className="mx-plays-choice">
          <button type="button" onClick={() => setLimit(limit + AT_ONCE)}>
            {t("Show more")}
          </button>
        </div>
      )}
      <Note>{t("Data from the NHL's public feed. It is unofficial and may change.")}</Note>
    </MatchDisclosure>
  );
}

function MlbSections({ feed, home, away }: { feed: LeagueFeed; home: SportsSide; away: SportsSide }) {
  const t = useT();
  const [pick, setPick] = useState(0);
  const atBat: AtBat | undefined = feed.atBats[Math.min(pick, feed.atBats.length - 1)];
  const [limit, setLimit] = useState(AT_ONCE);
  return (
    <>
      {atBat && (
        <MatchDisclosure title={t("Pitch data")} icon={CircleDot} count={String(atBat.pitches.length)} scroll={false}>
          <div className="mx-plays-choice" role="group" aria-label={t("At-bat")}>
            <button type="button" disabled={pick >= feed.atBats.length - 1} onClick={() => setPick(pick + 1)}>
              {t("Earlier")}
            </button>
            <button type="button" disabled={pick === 0} onClick={() => setPick(pick - 1)}>
              {t("Later")}
            </button>
          </div>
          <p className="mx-note">
            <strong>{atBat.label}</strong>
            {atBat.result ? ` · ${atBat.result}` : ""}
          </p>
          <StrikeZone pitches={atBat.pitches} />
          <ul className="mx-list">
            {atBat.pitches.map((pitch) => (
              <li key={pitch.id}>
                <span>
                  <strong>
                    {pitch.number}. {pitch.type}
                    {pitch.speed !== null ? ` · ${pitch.speed.toFixed(1)} mph` : ""}
                  </strong>
                  <small>
                    {pitch.call} · {t("count")} {pitch.count}
                  </small>
                </span>
              </li>
            ))}
          </ul>
          <Note>{t("Data from MLB's public stats feed. It is unofficial and may change.")}</Note>
        </MatchDisclosure>
      )}
      {feed.mix.length > 0 && (
        <MatchDisclosure title={t("Pitch mix")} icon={CircleDot} scroll={false}>
          <ul className="mx-list">
            {feed.mix.map((row) => (
              <li key={`${row.pitcher}|${row.type}`}>
                <span>
                  <strong>
                    {row.pitcher}: {row.type}
                  </strong>
                  <small>
                    {row.count} · {t("avg")} {row.avg.toFixed(1)} mph · {t("top")} {row.max.toFixed(1)} mph
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </MatchDisclosure>
      )}
      {feed.plays.length > 0 && (
        <MatchDisclosure title={t("At-bat results (MLB feed)")} icon={MessageSquareText} count={String(feed.plays.length)}>
          <ul className="mx-list">
            {feed.plays.slice(0, limit).map((play) => (
              <li key={play.id}>
                {play.side && <EventLogo side={play.side === "home" ? home : away} />}
                <span>
                  {play.key ? <strong>{play.text}</strong> : play.text}
                  <small>{play.time}</small>
                </span>
              </li>
            ))}
          </ul>
          {feed.plays.length > limit && (
            <div className="mx-plays-choice">
              <button type="button" onClick={() => setLimit(limit + AT_ONCE)}>
                {t("Show more")}
              </button>
            </div>
          )}
        </MatchDisclosure>
      )}
    </>
  );
}

const COLORS = { ball: "#4aa3ff", strike: "#ff5a4e", play: "#f2c744" } as const;

/** The plate seen from the catcher: 17 inches wide, top and bottom as measured for the batter. */
function StrikeZone({ pitches }: { pitches: PitchRow[] }) {
  const t = useT();
  const located = pitches.filter((pitch) => pitch.px !== null && pitch.pz !== null);
  if (!located.length) return null;
  const top = located[0].zoneTop ?? 3.4;
  const bottom = located[0].zoneBottom ?? 1.6;
  const width = 17 / 12;
  const scale = 60;
  const view = { x: -2, y: 0.3, w: 4, h: 4.2 };
  const sx = (feet: number) => (feet - view.x) * scale;
  const sy = (feet: number) => (view.y + view.h - feet) * scale;
  return (
    <svg
      viewBox={`0 0 ${view.w * scale} ${view.h * scale}`}
      role="img"
      aria-label={t("Where each pitch crossed the plate")}
      style={{ width: "100%", maxWidth: 260, display: "block", margin: "8px auto" }}
    >
      <rect
        x={sx(-width / 2)}
        y={sy(top)}
        width={width * scale}
        height={(top - bottom) * scale}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.5}
        strokeWidth={1.5}
      />
      {located.map((pitch) => (
        <g key={pitch.id}>
          <circle cx={sx(pitch.px!)} cy={sy(pitch.pz!)} r={9} fill={COLORS[pitch.kind]} fillOpacity={0.9} />
          <text x={sx(pitch.px!)} y={sy(pitch.pz!) + 3.5} fontSize={10} textAnchor="middle" fill="#111" fontWeight={700}>
            {pitch.number}
          </text>
        </g>
      ))}
    </svg>
  );
}
