import type { ReactElement } from "react";
import type { MatchField } from "@/lib/sports/match-extras";

/** Each surface in its own units (metres, feet), so circles stay round. */
export const FIELD_SIZE: Record<MatchField, { width: number; height: number }> = {
  pitch: { width: 105, height: 68 },
  court: { width: 94, height: 50 },
  rink: { width: 200, height: 85 },
  ballpark: { width: 98, height: 76 },
};

function Pitch() {
  const box = (x: number, away: boolean) => (
    <g transform={away ? "translate(105 0) scale(-1 1)" : undefined}>
      <rect x={x} y={13.84} width={16.5} height={40.32} />
      <rect x={x} y={24.84} width={5.5} height={18.32} />
      <rect x={-1.6} y={30.34} width={1.6} height={7.32} />
      <path d="M16.5 26.7 A9.15 9.15 0 0 1 16.5 41.3" />
    </g>
  );
  return (
    <>
      <rect width={105} height={68} />
      <line x1={52.5} y1={0} x2={52.5} y2={68} />
      <circle cx={52.5} cy={34} r={9.15} />
      {box(0, false)}
      {box(0, true)}
    </>
  );
}

function Court() {
  const half = (away: boolean) => (
    <g transform={away ? "translate(94 0) scale(-1 1)" : undefined}>
      <rect x={0} y={17} width={19} height={16} />
      <circle cx={19} cy={25} r={6} />
      <path d="M0 3 H14 A23.75 23.75 0 0 1 14 47 H0" />
      <circle cx={5.25} cy={25} r={0.75} />
      <path d="M4 21 H5.25 A4 4 0 0 1 5.25 29 H4" />
    </g>
  );
  return (
    <>
      <rect width={94} height={50} />
      <line x1={47} y1={0} x2={47} y2={50} />
      <circle cx={47} cy={25} r={6} />
      {half(false)}
      {half(true)}
    </>
  );
}

function Rink() {
  const half = (away: boolean) => (
    <g transform={away ? "translate(200 0) scale(-1 1)" : undefined}>
      <line x1={11} y1={2.5} x2={11} y2={82.5} />
      <line x1={75} y1={0} x2={75} y2={85} className="mx-line-strong" />
      <path d="M11 36.5 H14.5 A6 6 0 0 1 14.5 48.5 H11" />
      <rect x={7.7} y={39.5} width={3.3} height={6} />
      <circle cx={31} cy={20.5} r={15} />
      <circle cx={31} cy={64.5} r={15} />
    </g>
  );
  return (
    <>
      <rect width={200} height={85} rx={28} />
      <line x1={100} y1={0} x2={100} y2={85} />
      <circle cx={100} cy={42.5} r={15} />
      {half(false)}
      {half(true)}
    </>
  );
}

// Home plate sits at (0.5016, 0.793) of the feed's square, 2.5 feet to each of its 250 steps.
export const ballparkPoint = (x: number, y: number) => ({ x: x * 100 - 1, y: y * 100 - 10 });

function Ballpark() {
  const home = ballparkPoint(0.5016, 0.793);
  const step = 90 / 2.5 / 2.5;
  const d = step * Math.SQRT1_2;
  const reach = (330 / 2.5 / 2.5) * Math.SQRT1_2;
  const deep = 400 / 2.5 / 2.5;
  return (
    <>
      <path
        d={`M${home.x} ${home.y} L${home.x - reach} ${home.y - reach} Q${home.x} ${home.y - (2 * deep - reach)} ${home.x + reach} ${home.y - reach} Z`}
      />
      <path
        d={`M${home.x} ${home.y} l${d} ${-d} l${-d} ${-d} l${-d} ${d} Z`}
        className="mx-line-strong"
      />
      <path
        d={`M${home.x - 15} ${home.y - 15} Q${home.x} ${home.y - 36} ${home.x + 15} ${home.y - 15}`}
      />
    </>
  );
}

export const FIELD_ART: Record<MatchField, () => ReactElement> = {
  pitch: Pitch,
  court: Court,
  rink: Rink,
  ballpark: Ballpark,
};
