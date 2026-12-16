/**
 * The parts of ESPN's summary answer that can be drawn: where shots and hits came from, how the
 * win probability moved, drives, pressure, form and injuries. Missing or malformed parts are empty.
 *
 * Places run 0 (home goal) to 1 (away goal) along x, and 0 to 1 across y. The home team always
 * attacks to the right. On a ballpark x runs left to right and y from the outfield to home plate.
 */
export type Side = "home" | "away";
export type MatchField = "pitch" | "court" | "rink" | "ballpark";
export type MatchShot = {
  id: string;
  side: Side;
  x: number;
  y: number;
  result: "scored" | "target" | "missed";
  time: string;
  text: string;
};
export type WinPoint = { home: number; text: string };
export type WinSwing = { index: number; change: number; text: string };
export type PressureBar = { minute: number; home: number; away: number };
export type FormGame = {
  id: string;
  outcome: "win" | "draw" | "loss";
  score: string;
  opponent: string;
  logo: string;
  atHome: boolean;
  dateMs: number;
  competition: string;
};
export type MatchInjury = {
  id: string;
  name: string;
  position: string;
  status: string;
  detail: string;
  returnMs: number;
  image: string;
};
export type DrivePlay = {
  id: string;
  time: string;
  down: string;
  text: string;
  scoring: boolean;
};
export type MatchDrive = {
  id: string;
  side: Side;
  result: string;
  summary: string;
  startText: string;
  /** Yards from the home goal line, 0 to 100. */
  start: number | null;
  end: number | null;
  score: boolean;
  /** Who crossed the line; the defence does after a fumble or an interception. */
  touchdown: Side | null;
  time: string;
  plays: DrivePlay[];
};
export type Possession = { homeShare: number; home: string; away: string };
export type MatchFacts = {
  place: string;
  crowd: number;
  weather: string;
  officials: string[];
};
/** Who leads a team in one thing: in this game, or over the season before it starts. */
export type Performer = {
  id: string;
  what: string;
  name: string;
  value: string;
  image: string;
};
export type MatchPlay = {
  id: string;
  time: string;
  text: string;
  side: Side | null;
  key: boolean;
};
export type MatchExtras = {
  field?: MatchField;
  shots: MatchShot[];
  winChance: WinPoint[];
  swings: WinSwing[];
  pressure: PressureBar[];
  possession?: Possession;
  drives: MatchDrive[];
  form: Record<Side, FormGame[]>;
  injuries: Record<Side, MatchInjury[]>;
  facts: MatchFacts;
  performers: Record<Side, Performer[]>;
  /** Newest first. Football tells the same through its drives. */
  plays: MatchPlay[];
};

type Json = Record<string, any>;
type Teams = {
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
};

const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === "object") : [];
const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
const within = (value: unknown, low: number, high: number): number | null =>
  typeof value === "number" && value >= low && value <= high ? value : null;

function sideOf(team: Json | undefined, teams: Teams): Side | null {
  const id = text(team?.id);
  if (id) return id === teams.homeId ? "home" : id === teams.awayId ? "away" : null;
  const name = text(team?.displayName);
  if (!name) return null;
  return name === teams.homeName ? "home" : name === teams.awayName ? "away" : null;
}

const other = (side: Side): Side => (side === "home" ? "away" : "home");
/** Turns a point measured toward the side's own target so that home attacks right. */
const facing = (side: Side, x: number, y: number) =>
  side === "home" ? { x, y } : { x: 1 - x, y: 1 - y };

const QUARTERS = new Set(["football", "basketball"]);
function periodLabel(group: string, number: number): string {
  if (!(number > 0)) return "";
  if (QUARTERS.has(group))
    return number <= 4 ? `Q${number}` : number === 5 ? "OT" : `${number - 4}OT`;
  return number <= 3 ? `P${number}` : "OT";
}
const when = (group: string, play: Json) =>
  [periodLabel(group, Number(play.period?.number)), text(play.clock?.displayValue)]
    .filter(Boolean)
    .join(" ");

// Soccer

type SoccerKind = "goal" | "target" | "woodwork" | "off" | "blocked" | "corner" | "";

function soccerKind(type: string): SoccerKind {
  const value = type.toLowerCase();
  if (value.startsWith("goal kick")) return "";
  if (value.startsWith("goal") || value.includes("own goal") || value === "penalty - scored")
    return "goal";
  if (value.startsWith("penalty")) return value.includes("saved") ? "target" : "off";
  if (value.includes("on target")) return "target";
  if (value.includes("off target")) return "off";
  if (value.includes("blocked")) return "blocked";
  if (value.includes("woodwork")) return "woodwork";
  return value.includes("corner") ? "corner" : "";
}

type SoccerPlay = {
  play: Json;
  kind: SoccerKind;
  side: Side | null;
  minute: number | null;
};

/** Smaller leagues publish only goals and cards, as key events. */
function soccerPlays(data: Json, teams: Teams): SoccerPlay[] {
  const commentary = rows(data.commentary).flatMap((row) => (row.play ? [row.play as Json] : []));
  const seen = new Set<string>();
  return (commentary.length ? commentary : rows(data.keyEvents)).flatMap((play) => {
    const id = text(play.id);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    // "45'+2'" stays inside the half it was played in.
    const minute = /\d+/.exec(text(play.clock?.displayValue))?.[0];
    return [
      {
        play,
        kind: soccerKind(text(play.type?.text)),
        side: sideOf(play.team, teams),
        minute: minute === undefined ? null : Number(minute),
      },
    ];
  });
}

function soccerShots(plays: SoccerPlay[]): MatchShot[] {
  return plays.flatMap(({ play, kind, side }) => {
    const x = within(play.fieldPositionX, 0, 100);
    const y = within(play.fieldPositionY, 0, 100);
    if (!side || !kind || kind === "corner" || x === null || y === null || (!x && !y)) return [];
    return [
      {
        id: text(play.id),
        side,
        // The feed measures toward the goal the team attacks, right touchline at 0.
        ...facing(side, x / 100, 1 - y / 100),
        result: kind === "goal" ? "scored" : kind === "target" ? "target" : "missed",
        time: text(play.clock?.displayValue),
        text: text(play.text) || text(play.type?.text),
      } satisfies MatchShot,
    ];
  });
}

const WEIGHT: Record<SoccerKind, number> = {
  goal: 4,
  target: 3,
  woodwork: 3,
  off: 2,
  blocked: 2,
  corner: 1,
  "": 0,
};
const STEP = 5;

/** Which way the match leaned, five minutes at a time, from published shots, corners and goals. */
function pressure(plays: SoccerPlay[]): PressureBar[] {
  const bars: PressureBar[] = [];
  let any = false;
  for (const { kind, side, minute } of plays) {
    if (minute === null || minute > 130) continue;
    const slot = Math.floor(minute / STEP);
    while (bars.length <= slot) bars.push({ minute: bars.length * STEP, home: 0, away: 0 });
    if (!side || !WEIGHT[kind]) continue;
    bars[slot][side] += WEIGHT[kind];
    any = true;
  }
  return any ? bars : [];
}

// Basketball: one half court, the basket at (25, 0), in feet. Huge negatives mean "no place".

function basketballShots(plays: Json[], teams: Teams): MatchShot[] {
  return plays.flatMap((play) => {
    const side = sideOf(play.team, teams);
    const x = within(play.coordinate?.x, 0, 50);
    const y = within(play.coordinate?.y, -5.5, 89);
    if (!side || !play.shootingPlay || x === null || y === null) return [];
    if (/free throw/i.test(text(play.type?.text))) return [];
    return [
      {
        id: text(play.id),
        side,
        ...facing(side, 1 - (y + 5.25) / 94, x / 50),
        result: play.scoringPlay ? "scored" : "missed",
        time: when("basketball", play),
        text: text(play.text),
      } satisfies MatchShot,
    ];
  });
}

// Hockey

const HOCKEY_SHOTS: Record<string, MatchShot["result"]> = {
  goal: "scored",
  shot: "target",
  missed: "missed",
  blocked: "missed",
};

function hockeyShots(plays: Json[], teams: Teams): MatchShot[] {
  const kind = (play: Json) => (play.scoringPlay ? "goal" : text(play.type?.text).toLowerCase());
  const key = (play: Json) => `${text(play.team?.id)}|${text(play.period?.number)}`;
  // Teams swap ends each period, so each team's own shots say which way it was going.
  const lean = new Map<string, number>();
  for (const play of plays) {
    const x = within(play.coordinate?.x, -100, 100);
    if (x !== null && ["goal", "shot", "missed"].includes(kind(play)))
      lean.set(key(play), (lean.get(key(play)) ?? 0) + x);
  }
  return plays.flatMap((play) => {
    const side = sideOf(play.team, teams);
    const x = within(play.coordinate?.x, -100, 100);
    const y = within(play.coordinate?.y, -43, 43);
    const result = HOCKEY_SHOTS[kind(play)];
    if (!side || !result || x === null || y === null) return [];
    const right = (lean.get(key(play)) ?? 0) >= 0;
    const along = ((right ? x : -x) + 100) / 200;
    const across = Math.min(1, Math.max(0, ((right ? -y : y) + 42.5) / 85));
    return [
      {
        id: text(play.id),
        // A blocked try is credited to the blocker; it belongs to the team that shot.
        side: kind(play) === "blocked" ? other(side) : side,
        ...facing(side, along, across),
        result,
        time: when("hockey", play),
        text: text(play.text),
      } satisfies MatchShot,
    ];
  });
}

// Baseball: the pitch put in play has the place, the "Play Result" row after it has the words.

function baseballHits(plays: Json[]): MatchShot[] {
  const places = new Map<string, { x: number; y: number }>();
  for (const play of plays) {
    const type = text(play.type?.text);
    const x = within(play.hitCoordinate?.x, 0, 250);
    const y = within(play.hitCoordinate?.y, 0, 250);
    if (type === "Play Result" || /foul/i.test(type) || x === null || y === null) continue;
    if (text(play.atBatId)) places.set(text(play.atBatId), { x: x / 250, y: y / 250 });
  }
  return plays.flatMap((play) => {
    if (text(play.type?.text) !== "Play Result") return [];
    const place = places.get(text(play.atBatId));
    const outcome = `${text(play.alternativeType?.text)} ${text(play.alternativeType?.type)}`;
    const hit = /\b(single|double|triple|home[- ]run)\b/i.test(outcome) && !/play/i.test(outcome);
    if (!place || (!hit && !/out|double[- ]play|choice|sacrifice/i.test(outcome))) return [];
    const half = text(play.period?.type);
    return [
      {
        id: text(play.id),
        side: /^top/i.test(half) ? "away" : "home",
        ...place,
        result: hit ? "scored" : "missed",
        time: [half, text(play.period?.number)].filter(Boolean).join(" "),
        text: text(play.text),
      } satisfies MatchShot,
    ];
  });
}

// American football

function parseDrives(data: Json, teams: Teams): MatchDrive[] {
  const current: Json | undefined = data.drives?.current;
  const currentId = text(current?.id);
  const listed = rows(data.drives?.previous).filter((d) => !currentId || text(d.id) !== currentId);
  return [...listed, ...(current ? [current] : [])].flatMap((drive) => {
    const side = sideOf(drive.team, teams);
    const id = text(drive.id);
    if (!side || !id) return [];
    const plays = rows(drive.plays);
    const last = plays.at(-1);
    const result = text(drive.displayResult) || text(drive.result);
    return [
      {
        id,
        side,
        result,
        summary: text(drive.description),
        startText: text(drive.start?.text),
        start: within(drive.start?.yardLine, 0, 100),
        end: within(drive.end?.yardLine, 0, 100) ?? within(last?.end?.yardLine, 0, 100),
        score: drive.isScore === true,
        touchdown: !/touchdown/i.test(result)
          ? null
          : /fumble|interception|return|block/i.test(result)
            ? other(side)
            : side,
        time: [
          periodLabel("football", Number(drive.start?.period?.number)),
          text(drive.start?.clock?.displayValue),
        ]
          .filter(Boolean)
          .join(" "),
        plays: plays.flatMap((play, i) =>
          text(play.text)
            ? [
                {
                  id: text(play.id) || `${id}-${i}`,
                  time: when("football", play),
                  down: text(play.start?.downDistanceText),
                  text: text(play.text),
                  scoring: play.scoringPlay === true,
                },
              ]
            : [],
        ),
      },
    ];
  });
}

// Around the match

export function parseInjury(row: Json): MatchInjury | null {
  const name = text(row.athlete?.displayName);
  if (!name) return null;
  const details: Json = row.details ?? {};
  const words = [details.side, details.type, details.detail]
    .map(text)
    .filter((word) => word && word !== "Not Specified");
  return {
    id: text(row.athlete?.id) || text(row.id) || name,
    name,
    position: text(row.athlete?.position?.abbreviation),
    status: text(row.status) || text(details.fantasyStatus?.displayDescription),
    detail: words.join(" ") || text(row.shortComment),
    returnMs: Date.parse(text(details.returnDate)) || 0,
    image: text(row.athlete?.headshot?.href) || text(row.athlete?.headshot),
  };
}

function parseForm(events: Json[], teamId: string): FormGame[] {
  return events
    .flatMap((event) => {
      const letter = text(event.gameResult).charAt(0).toUpperCase();
      const outcome =
        letter === "W" ? "win" : letter === "L" ? "loss" : "DT".includes(letter) ? "draw" : null;
      if (!letter || !outcome) return [];
      const atHome = text(event.homeTeamId) === teamId;
      const home = text(event.homeTeamScore);
      const away = text(event.awayTeamScore);
      return [
        {
          id: text(event.id),
          outcome,
          score:
            home && away ? (atHome ? `${home}–${away}` : `${away}–${home}`) : text(event.score),
          opponent: text(event.opponent?.displayName),
          logo: text(event.opponentLogo) || text(event.opponent?.logo),
          atHome,
          dateMs: Date.parse(text(event.gameDate)) || 0,
          competition: text(event.leagueName),
        } satisfies FormGame,
      ];
    })
    .sort((a, b) => a.dateMs - b.dateMs);
}

function bySide<T>(entries: Json[], teams: Teams, read: (entry: Json, id: string) => T[]) {
  const out: Record<Side, T[]> = { home: [], away: [] };
  for (const entry of entries) {
    const side = sideOf(entry.team, teams);
    if (side) out[side] = read(entry, text(entry.team?.id));
  }
  return out;
}

const MIN_SWING = 0.03;
const MAX_SWINGS = 5;

/** The plays that moved the win probability most, biggest first. */
export function winSwings(points: WinPoint[]): WinSwing[] {
  return points
    .map((point, index) => ({
      index,
      change: index ? point.home - points[index - 1].home : 0,
      text: point.text,
    }))
    .filter((swing) => Math.abs(swing.change) >= MIN_SWING && swing.text)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, MAX_SWINGS);
}

function parseWinChance(data: Json): WinPoint[] {
  const plays = [
    ...rows(data.plays),
    ...rows(data.drives?.previous).flatMap((drive) => rows(drive.plays)),
    ...rows(data.drives?.current?.plays),
  ];
  const words = new Map(plays.map((play) => [text(play.id), text(play.text)]));
  return rows(data.winprobability).flatMap((row) => {
    const home = within(row.homeWinPercentage, 0, 1);
    return home === null ? [] : [{ home, text: words.get(text(row.playId)) ?? "" }];
  });
}

const minutes = (value: string): number => {
  const [m, s] = value.split(":").map(Number);
  return Number.isFinite(m) ? m + (Number.isFinite(s) ? s / 60 : 0) : 0;
};

/** A percentage in soccer, minutes on the clock in football. */
function parsePossession(data: Json, teams: Teams): Possession | undefined {
  const value = (side: Side) => {
    const team = rows(data.boxscore?.teams).find((row) => sideOf(row.team, teams) === side);
    const stats = rows(team?.statistics);
    const stat = ["possessionPct", "possessionTime"]
      .map((name) => stats.find((row) => row.name === name))
      .find(Boolean);
    return {
      shown: text(stat?.displayValue),
      percent: stat?.name === "possessionPct",
    };
  };
  const home = value("home");
  const away = value("away");
  const a = minutes(home.shown);
  const b = minutes(away.shown);
  if (!(a + b > 0)) return undefined;
  const shown = (side: typeof home) =>
    side.percent && !side.shown.endsWith("%") ? `${side.shown}%` : side.shown;
  return { homeShare: a / (a + b), home: shown(home), away: shown(away) };
}

const FIELDS: Record<string, MatchField> = {
  soccer: "pitch",
  basketball: "court",
  hockey: "rink",
  baseball: "ballpark",
};

function parseFacts(data: Json): MatchFacts {
  const info: Json = data.gameInfo ?? {};
  const address: Json = info.venue?.address ?? {};
  const weather: Json = info.weather ?? {};
  const degrees =
    within(weather.temperature, -80, 140) ?? within(weather.highTemperature, -80, 140);
  return {
    place: [text(info.venue?.fullName), text(address.city), text(address.state)]
      .filter(Boolean)
      .join(", "),
    crowd: within(info.attendance, 1, 1_000_000) ?? 0,
    weather: [text(weather.displayValue), degrees === null ? "" : `${Math.round(degrees)}°F`]
      .filter(Boolean)
      .join(", "),
    officials: rows(info.officials).flatMap((row) => {
      const name = text(row.displayName) || text(row.fullName);
      const role = text(row.position?.displayName);
      return name ? [role ? `${name} (${role})` : name] : [];
    }),
  };
}

function parsePerformers(entry: Json): Performer[] {
  return rows(entry.leaders).flatMap((kind) => {
    const best = rows(kind.leaders)[0];
    const name = text(best?.athlete?.displayName);
    const value = text(best?.displayValue);
    if (!name || !value) return [];
    return [
      {
        id: `${text(kind.name)}-${text(best.athlete.id)}`,
        what: text(kind.displayName) || text(kind.name),
        name,
        value,
        image: text(best.athlete.headshot?.href),
      },
    ];
  });
}

const PLAYS_LIMIT = 600;

function parsePlays(data: Json, group: string, teams: Teams, soccer: SoccerPlay[]): MatchPlay[] {
  if (group === "football") return [];
  if (group === "soccer") {
    const key = /goal|penalty|red card|yellow card|woodwork|var /i;
    return soccer
      .flatMap(({ play, kind, side }, index) => {
        const words = text(play.text) || text(play.type?.text);
        if (!words) return [];
        return [
          {
            id: text(play.id) || `play-${index}`,
            time: text(play.clock?.displayValue),
            text: words,
            side,
            key:
              kind === "goal" ||
              (kind === "" &&
                key.test(text(play.type?.text)) &&
                !/goal kick/i.test(text(play.type?.text))),
          },
        ];
      })
      .reverse()
      .slice(0, PLAYS_LIMIT);
  }
  return rows(data.plays)
    .flatMap((play, index) => {
      const words = text(play.text);
      // Baseball publishes every pitch; the result of the at-bat carries the words.
      if (!words || (group === "baseball" && text(play.type?.text) !== "Play Result")) return [];
      const inning = [text(play.period?.type), text(play.period?.number)].filter(Boolean).join(" ");
      return [
        {
          id: text(play.id) || `play-${index}`,
          time: group === "baseball" ? inning : when(group, play),
          text: words,
          side: sideOf(play.team, teams),
          key: play.scoringPlay === true,
        },
      ];
    })
    .reverse()
    .slice(0, PLAYS_LIMIT);
}

export function parseMatchExtras(data: Json, group: string, teams: Teams): MatchExtras {
  const soccer = group === "soccer" ? soccerPlays(data, teams) : [];
  const plays = rows(data.plays);
  const shots =
    group === "soccer"
      ? soccerShots(soccer)
      : group === "basketball"
        ? basketballShots(plays, teams)
        : group === "hockey"
          ? hockeyShots(plays, teams)
          : group === "baseball"
            ? baseballHits(plays)
            : [];
  const winChance = parseWinChance(data);
  return {
    field: shots.length ? FIELDS[group] : undefined,
    shots,
    winChance,
    swings: winSwings(winChance),
    pressure: pressure(soccer),
    possession: parsePossession(data, teams),
    drives: group === "football" ? parseDrives(data, teams) : [],
    form: bySide(rows(data.lastFiveGames), teams, (entry, id) => parseForm(rows(entry.events), id)),
    injuries: bySide(rows(data.injuries), teams, (entry) =>
      rows(entry.injuries).flatMap((row) => parseInjury(row) ?? []),
    ),
    facts: parseFacts(data),
    performers: bySide(rows(data.leaders), teams, parsePerformers),
    plays: parsePlays(data, group, teams, soccer),
  };
}
