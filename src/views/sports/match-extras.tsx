import { useState, type PointerEvent } from "react";
import {
  Activity,
  Crosshair,
  HeartPulse,
  Info,
  LineChart,
  ListOrdered,
  MessageSquareText,
  Star,
  TrendingUp,
} from "lucide-react";
import { useT, useUiLanguage } from "@/lib/i18n";
import type { SportsMatchDetail, SportsSide } from "@/lib/sports/espn-types";
import type {
  FormGame,
  MatchDrive,
  MatchExtras,
  MatchInjury,
  MatchPlay,
  MatchShot,
  Performer,
  Side,
} from "@/lib/sports/match-extras";
import { FIELD_ART, FIELD_SIZE, ballparkPoint } from "./field-art";
import { FormSquares } from "./form-squares";
import { EventLogo } from "./hub-cards";
import { MatchDisclosure } from "./match-disclosure";
import { LeagueFeedSections } from "./league-feed-sections";
import "./match-extras.css";

type Sides = Record<Side, SportsSide>;

/** The drawn parts of a game page. Each section appears only when the feed published it. */
export function MatchExtrasSections({ detail }: { detail: SportsMatchDetail }) {
  const t = useT();
  const locale = useUiLanguage();
  const extras = detail.extras;
  if (!extras) return null;
  const sides: Sides = { home: detail.home, away: detail.away };
  const injured = extras.injuries.home.length + extras.injuries.away.length;
  const { facts, performers } = extras;
  const known = [
    { what: t("Where"), value: facts.place },
    {
      what: t("Crowd"),
      value: facts.crowd ? facts.crowd.toLocaleString(locale) : "",
    },
    { what: t("Weather"), value: facts.weather },
    { what: t("Officials"), value: facts.officials.slice(0, 4).join(", ") },
  ].filter((fact) => fact.value);
  return (
    <>
      {(performers.home.length > 0 || performers.away.length > 0) && (
        <MatchDisclosure
          title={detail.state === "pre" ? t("Ones to watch") : t("Top performers")}
          icon={Star}
          scroll={false}
        >
          <div className="mx-columns">
            <Performers side={sides.away} list={performers.away} />
            <Performers side={sides.home} list={performers.home} />
          </div>
        </MatchDisclosure>
      )}
      {extras.winChance.length > 2 && (
        <MatchDisclosure title={t("Win probability")} icon={LineChart} scroll={false}>
          <WinChart extras={extras} sides={sides} />
        </MatchDisclosure>
      )}
      {extras.field && (
        <MatchDisclosure
          title={extras.field === "ballpark" ? t("Hit chart") : t("Shot map")}
          icon={Crosshair}
          count={String(extras.shots.length)}
          scroll={false}
        >
          <ShotMap field={extras.field} shots={extras.shots} sides={sides} />
        </MatchDisclosure>
      )}
      {(extras.pressure.length > 1 || extras.possession) && (
        <MatchDisclosure
          title={extras.pressure.length > 1 ? t("Pressure and possession") : t("Possession")}
          icon={Activity}
          scroll={false}
        >
          <Pressure extras={extras} sides={sides} />
        </MatchDisclosure>
      )}
      {extras.drives.length > 0 && (
        <MatchDisclosure
          title={t("Drives")}
          icon={ListOrdered}
          count={String(extras.drives.length)}
          scroll={false}
        >
          <Drives drives={extras.drives} sides={sides} />
        </MatchDisclosure>
      )}
      {extras.plays?.length > 0 && (
        <MatchDisclosure title={t("Plays")} icon={MessageSquareText}>
          <Plays plays={extras.plays} sides={sides} />
        </MatchDisclosure>
      )}
      <LeagueFeedSections detail={detail} />
      {(extras.form.home.length > 0 || extras.form.away.length > 0) && (
        <MatchDisclosure title={t("Last five games")} icon={TrendingUp} scroll={false}>
          <div className="mx-columns">
            <Form side={sides.away} games={extras.form.away} />
            <Form side={sides.home} games={extras.form.home} />
          </div>
        </MatchDisclosure>
      )}
      {injured > 0 && (
        <MatchDisclosure title={t("Injuries")} icon={HeartPulse} count={String(injured)}>
          <div className="mx-columns">
            <Injuries side={sides.away} injuries={extras.injuries.away} />
            <Injuries side={sides.home} injuries={extras.injuries.home} />
          </div>
        </MatchDisclosure>
      )}
      {known.length > 0 && (
        <MatchDisclosure title={t("Match facts")} icon={Info} scroll={false}>
          <ul className="mx-list">
            {known.map((fact) => (
              <li key={fact.what}>
                <span>
                  <strong>{fact.value}</strong>
                  <small>{fact.what}</small>
                </span>
              </li>
            ))}
          </ul>
        </MatchDisclosure>
      )}
    </>
  );
}

function Performers({ side, list }: { side: SportsSide; list: Performer[] }) {
  if (!list.length) return null;
  return (
    <section>
      <TeamHeading side={side} />
      <ul className="mx-list">
        {list.map((one) => (
          <li key={one.id}>
            <InjuryPhoto image={one.image} />
            <span>
              <strong>{one.name}</strong>
              <small>{one.what}</small>
            </span>
            <b>{one.value}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Legend({ sides }: { sides: Sides }) {
  return (
    <div className="mx-legend">
      {(["away", "home"] as const).map((side) => (
        <span key={side} data-side={side}>
          <i aria-hidden="true" />
          <EventLogo side={sides[side]} />
          <strong>{sides[side].name}</strong>
        </span>
      ))}
    </div>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

function WinChart({ extras, sides }: { extras: MatchExtras; sides: Sides }) {
  const t = useT();
  const points = extras.winChance;
  const [picked, setPicked] = useState(points.length - 1);
  const index = Math.min(picked, points.length - 1);
  const x = (i: number) => (i / (points.length - 1)) * 1000;
  const y = (home: number) => (1 - home) * 200;
  const line = points
    .map((point, i) => `${x(i).toFixed(1)} ${y(point.home).toFixed(1)}`)
    .join(" L");
  const area = `M0 100 L${line} L1000 100 Z`;
  const point = points[index];
  const leader: Side = point.home >= 0.5 ? "home" : "away";
  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setPicked(Math.round(part * (points.length - 1)));
  };
  return (
    <div className="mx-win">
      <Legend sides={sides} />
      <p className="mx-win-now" aria-live="polite">
        <strong>
          {sides[leader].name} {percent(leader === "home" ? point.home : 1 - point.home)}
        </strong>
        <span>{point.text}</span>
      </p>
      <svg
        viewBox="0 0 1000 200"
        preserveAspectRatio="none"
        role="img"
        aria-label={t("Win probability")}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={() => setPicked(points.length - 1)}
      >
        <clipPath id="mx-win-home">
          <rect width={1000} height={100} />
        </clipPath>
        <clipPath id="mx-win-away">
          <rect y={100} width={1000} height={100} />
        </clipPath>
        <path d={area} className="mx-home" clipPath="url(#mx-win-home)" />
        <path d={area} className="mx-away" clipPath="url(#mx-win-away)" />
        <line x1={0} x2={1000} y1={100} y2={100} className="mx-mid" />
        <path d={`M${line}`} className="mx-curve" />
        <line x1={x(index)} x2={x(index)} y1={0} y2={200} className="mx-cursor" />
      </svg>
      {extras.swings.length > 0 && (
        <>
          <h4>{t("Biggest swings")}</h4>
          <ul className="mx-swings">
            {extras.swings.map((swing) => {
              const side: Side = swing.change > 0 ? "home" : "away";
              return (
                <li key={swing.index}>
                  <button type="button" onClick={() => setPicked(swing.index)}>
                    <EventLogo side={sides[side]} />
                    <span>{swing.text}</span>
                    <b>+{Math.round(Math.abs(swing.change) * 100)}%</b>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function ShotMap({
  field,
  shots,
  sides,
}: {
  field: NonNullable<MatchExtras["field"]>;
  shots: MatchShot[];
  sides: Sides;
}) {
  const t = useT();
  const [picked, setPicked] = useState<MatchShot | null>(null);
  const [only, setOnly] = useState<Side | "all">("all");
  const { width, height } = FIELD_SIZE[field];
  const Art = FIELD_ART[field];
  const ballpark = field === "ballpark";
  const radius = width / (ballpark ? 70 : 105);
  const place = (shot: MatchShot) =>
    ballpark ? ballparkPoint(shot.x, shot.y) : { x: shot.x * width, y: shot.y * height };
  const shown = shots.filter((shot) => only === "all" || shot.side === only);
  const marks: [MatchShot["result"], string][] = ballpark
    ? [
        ["scored", t("Hit")],
        ["missed", t("Out")],
      ]
    : field === "court"
      ? [
          ["scored", t("Made")],
          ["missed", t("Missed")],
        ]
      : [
          ["scored", t("Goal")],
          ["target", t("On target")],
          ["missed", t("Missed or blocked")],
        ];
  return (
    <div className="mx-shots">
      <div className="mx-filter" role="group" aria-label={t("Teams")}>
        {(["all", "away", "home"] as const).map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={only === side}
            onClick={() => setOnly(side)}
          >
            {side === "all" ? (
              t("Both teams")
            ) : (
              <>
                <i data-side={side} aria-hidden="true" />
                {sides[side].name}
              </>
            )}
          </button>
        ))}
      </div>
      <svg
        viewBox={`-3 -3 ${width + 6} ${height + 6}`}
        className={`mx-field is-${field}`}
        role="img"
        aria-label={ballpark ? t("Hit chart") : t("Shot map")}
      >
        <g className="mx-lines">
          <Art />
        </g>
        {shown.map((shot) => {
          const { x, y } = place(shot);
          return (
            <circle
              key={shot.id}
              cx={x}
              cy={y}
              r={shot.result === "scored" ? radius * 1.15 : radius}
              className="mx-shot"
              data-side={shot.side}
              data-result={shot.result}
              data-picked={picked?.id === shot.id || undefined}
              onClick={() => setPicked(shot)}
              onPointerEnter={() => setPicked(shot)}
            >
              <title>{`${shot.time} · ${shot.text}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="mx-marks">
        {marks.map(([result, label]) => (
          <span key={result}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <circle cx={6} cy={6} r={4.5} className="mx-shot" data-result={result} />
            </svg>
            {label}
          </span>
        ))}
        {!ballpark && <span>{t("{team} attacks to the right", { team: sides.home.name })}</span>}
      </div>
      <p className="mx-picked" aria-live="polite">
        {picked
          ? `${picked.time} · ${picked.text}`
          : t("Point at or choose a mark to read what happened.")}
      </p>
    </div>
  );
}

function Pressure({ extras, sides }: { extras: MatchExtras; sides: Sides }) {
  const t = useT();
  const bars = extras.pressure;
  const top = Math.max(1, ...bars.flatMap((bar) => [bar.home, bar.away]));
  return (
    <div className="mx-pressure">
      <Legend sides={sides} />
      {extras.possession && (
        <div className="mx-possession">
          <b>{extras.possession.away}</b>
          <span role="img" aria-label={t("Possession")}>
            <i className="mx-away-bg" style={{ flex: 1 - extras.possession.homeShare }} />
            <i className="mx-home-bg" style={{ flex: extras.possession.homeShare }} />
          </span>
          <b>{extras.possession.home}</b>
        </div>
      )}
      {bars.length > 1 && (
        <>
          <svg
            viewBox={`0 0 ${bars.length * 10} 100`}
            preserveAspectRatio="none"
            role="img"
            aria-label={t("Pressure")}
          >
            {bars.map((bar, i) => (
              <g key={bar.minute}>
                <title>{`${bar.minute}'–${bar.minute + 5}'`}</title>
                <rect
                  className="mx-home"
                  x={i * 10 + 1}
                  width={8}
                  y={50 - (bar.home / top) * 48}
                  height={(bar.home / top) * 48}
                />
                <rect
                  className="mx-away"
                  x={i * 10 + 1}
                  width={8}
                  y={50}
                  height={(bar.away / top) * 48}
                />
              </g>
            ))}
            <line x1={0} x2={bars.length * 10} y1={50} y2={50} className="mx-mid" />
          </svg>
          <div className="mx-minutes" aria-hidden="true">
            <span>0'</span>
            <span>{bars.length * 5}'</span>
          </div>
          <p className="mx-note">
            {t("Worked out from shots, corners and goals, five minutes at a time.")}
          </p>
        </>
      )}
    </div>
  );
}

function Drives({ drives, sides }: { drives: MatchDrive[]; sides: Sides }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="mx-drives">
      <Legend sides={sides} />
      <p className="mx-note">
        {t("{home} goal line on the left, {away} goal line on the right.", {
          home: sides.home.name,
          away: sides.away.name,
        })}
      </p>
      {drives.map((drive) => {
        const start = drive.start ?? 50;
        // A touchdown crosses the line its scorer attacks: home goes right, away goes left.
        const end = drive.touchdown ? (drive.touchdown === "home" ? 100 : 0) : (drive.end ?? start);
        const expanded = open === drive.id;
        return (
          <div key={drive.id} className="mx-drive" data-score={drive.score || undefined}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : drive.id)}
            >
              <EventLogo side={sides[drive.side]} />
              <span className="mx-drive-copy">
                <strong>{drive.result || t("In progress")}</strong>
                <small>{[drive.time, drive.summary].filter(Boolean).join(" · ")}</small>
              </span>
              <svg viewBox="-2 0 104 14" preserveAspectRatio="none" aria-hidden="true">
                {Array.from({ length: 11 }, (_, i) => (
                  <line key={i} x1={i * 10} x2={i * 10} y1={0} y2={14} className="mx-yard" />
                ))}
                <rect
                  className={drive.side === "home" ? "mx-home" : "mx-away"}
                  x={Math.min(start, end)}
                  width={Math.max(1, Math.abs(end - start))}
                  y={4}
                  height={6}
                  rx={1}
                />
                <rect className="mx-drive-end" x={end - 0.5} width={1} y={1} height={12} />
              </svg>
            </button>
            {expanded && (
              <ol>
                {drive.plays.map((play) => (
                  <li key={play.id} data-scoring={play.scoring || undefined}>
                    <small>{[play.time, play.down].filter(Boolean).join(" · ")}</small>
                    <span>{play.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </div>
  );
}

const PLAYS_AT_ONCE = 60;

/** The key moments, or every play, newest first. A basketball game scores too often for moments, so it starts on every play. */
function Plays({ plays, sides }: { plays: MatchPlay[]; sides: Sides }) {
  const t = useT();
  const moments = plays.filter((play) => play.key);
  const useful = moments.length > 0 && moments.length < plays.length;
  const [all, setAll] = useState(!useful || moments.length > 40);
  const [limit, setLimit] = useState(PLAYS_AT_ONCE);
  const list = all || !useful ? plays : moments;
  return (
    <div>
      {useful && (
        <div className="mx-plays-choice" role="group" aria-label={t("Plays")}>
          <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>
            {t("Key moments")}
          </button>
          <button type="button" aria-pressed={all} onClick={() => setAll(true)}>
            {t("Every play")}
          </button>
        </div>
      )}
      <ul className="mx-list">
        {list.slice(0, limit).map((play) => (
          <li key={play.id}>
            {play.side && <EventLogo side={sides[play.side]} />}
            <span>
              {play.key ? <strong>{play.text}</strong> : play.text}
              {play.time && <small>{play.time}</small>}
            </span>
          </li>
        ))}
      </ul>
      {list.length > limit && (
        <div className="mx-plays-choice">
          <button type="button" onClick={() => setLimit(limit + PLAYS_AT_ONCE)}>
            {t("Show more")}
          </button>
        </div>
      )}
    </div>
  );
}

function TeamHeading({ side }: { side: SportsSide }) {
  return (
    <h4 className="mx-team">
      <EventLogo side={side} />
      {side.name}
    </h4>
  );
}

function Form({ side, games }: { side: SportsSide; games: FormGame[] }) {
  const t = useT();
  const locale = useUiLanguage();
  if (!games.length) return null;
  return (
    <section>
      <TeamHeading side={side} />
      <FormSquares outcomes={games.map((game) => game.outcome)} />
      <ul className="mx-list">
        {[...games].reverse().map((game) => (
          <li key={game.id}>
            <EventLogo side={{ ...side, logo: game.logo, name: game.opponent }} />
            <span>
              <strong>
                {game.atHome ? t("vs") : t("at")} {game.opponent}
              </strong>
              <small>
                {[
                  game.dateMs
                    ? new Date(game.dateMs).toLocaleDateString(locale, {
                        month: "short",
                        day: "numeric",
                      })
                    : "",
                  game.competition,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <b data-outcome={game.outcome}>{game.score}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Injuries({ side, injuries }: { side: SportsSide; injuries: MatchInjury[] }) {
  if (!injuries.length) return null;
  return (
    <section>
      <TeamHeading side={side} />
      <InjuryList injuries={injuries} />
    </section>
  );
}

export function InjuryList({ injuries }: { injuries: MatchInjury[] }) {
  const t = useT();
  const locale = useUiLanguage();
  return (
    <ul className="mx-list">
      {injuries.map((injury) => (
        <li key={injury.id}>
          <InjuryPhoto image={injury.image} />
          <span>
            <strong>
              {injury.name}
              {injury.position && <em>{injury.position}</em>}
            </strong>
            <small>
              {[
                injury.detail,
                injury.returnMs > Date.now()
                  ? t("Expected back {date}", {
                      date: new Date(injury.returnMs).toLocaleDateString(locale, {
                        month: "short",
                        day: "numeric",
                      }),
                    })
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <b>{injury.status}</b>
        </li>
      ))}
    </ul>
  );
}

function InjuryPhoto({ image }: { image: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="mx-photo">
      {image && !failed && (
        <img src={image} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </span>
  );
}
