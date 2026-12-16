// Checks the rules in ReadAhead.tla, then plants bugs to prove that it would notice them.
//   TLA2TOOLS=/path/to/tla2tools.jar node android-tv/formal/check.mjs [quick]
// The checker is free: https://github.com/tlaplus/tlaplus/releases
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const jar = process.env.TLA2TOOLS;
if (!jar) throw new Error("Set TLA2TOOLS to the path of tla2tools.jar");
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin/java") : "java";
const here = dirname(fileURLToPath(import.meta.url));

const rules = ["RetryTries", "PatientWhileFlowing", "LetGoBeforePause", "HangUpAlways"];
const planted = ["StealBusySlot", "FreeTooEarly", "ReaderNotCounted"];
const always = ["RightBytes", "FreedOnce", "NoFalseAlarm", "NotHeld"];
const inTheEnd = ["MovieGoesOn", "MemoryReturns"];
const small = {
  Workers: 2,
  Last: 3,
  Parts: 2,
  Ahead: 1,
  Behind: 0,
  MaxFailures: 1,
  Seeks: 1,
  Outages: 1,
};

function run({ flip = [], only = [...always, ...inTheEnd], size = {} }) {
  const n = { ...small, ...size };
  const dir = mkdtempSync(join(tmpdir(), "read-ahead-"));
  const set = Array.from({ length: n.Workers }, (_, i) => `w${i}`).join(", ");
  const flags = [
    ...rules.map((r) => [r, !flip.includes(r)]),
    ...planted.map((p) => [p, flip.includes(p)]),
  ];
  const lines = [
    "SPECIFICATION Spec",
    "CHECK_DEADLOCK FALSE",
    "CONSTANTS",
    `  Workers = {${set}}`,
    ...Object.entries(n)
      .filter(([k]) => k !== "Workers")
      .map(([k, v]) => `  ${k} = ${v}`),
    ...flags.map(([k, v]) => `  ${k} = ${v ? "TRUE" : "FALSE"}`),
    ...only.map((p) => `${always.includes(p) ? "INVARIANT" : "PROPERTY"} ${p}`),
  ];
  copyFileSync(join(here, "ReadAhead.tla"), join(dir, "ReadAhead.tla"));
  writeFileSync(join(dir, "ReadAhead.cfg"), lines.join("\n"));
  const r = spawnSync(
    java,
    [
      "-XX:+UseParallelGC",
      "-cp",
      jar,
      "tlc2.TLC",
      "-workers",
      "auto",
      "-metadir",
      join(dir, "states"),
      "ReadAhead.tla",
    ],
    { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  rmSync(dir, { recursive: true, force: true });
  const out = r.stdout + r.stderr;
  const states =
    out
      .match(/(\d[\d,]*) distinct states found/g)
      ?.at(-1)
      ?.split(" ")[0] ?? "?";
  const clean = out.includes("No error has been found");
  const broke = /Invariant \w+ is violated|[Tt]emporal propert\w+ .*violated/.test(out);
  if (!clean && !broke) throw new Error(`The checker itself failed:\n${out.slice(0, 3000)}`);
  return { clean, states, out };
}

let wrong = 0;
function expect(name, clean, options) {
  if (process.env.NAME && !name.includes(process.env.NAME)) return;
  const r = run(options);
  if (r.clean !== clean) wrong++;
  console.log(
    `${r.clean === clean ? "ok   " : "WRONG"} ${r.clean ? "holds " : "breaks"} ${name} (${r.states} states)`,
  );
  if (process.env.TRACE || (clean && !r.clean))
    console.log(r.out.slice(r.out.indexOf("Error:"), r.out.indexOf("Error:") + 20000));
}

if (process.env.ONLY) {
  const [flip, only] = process.env.ONLY.split(":").map((s) => s.split(",").filter(Boolean));
  expect(process.env.ONLY, false, { flip, only: only?.length ? only : undefined });
} else {
  expect("the rules as they are", true, {});
  if (process.argv[2] !== "quick") {
    // Bigger, so without the two slow promises about what happens in the end.
    const only = always;
    expect("3 workers", true, { only, size: { Workers: 3, Parts: 1, Last: 2 } });
    expect("2 outages, errors that take longer", true, {
      only,
      size: { Outages: 2, MaxFailures: 2 },
    });
    expect("a longer film", true, { only, size: { Last: 4 } }); // With 2 jumps: 252 million states, held on 2026-12-15.
  }
  // Each rule is needed: without it, the promise beside it breaks.
  expect("without RetryTries: MovieGoesOn", false, { flip: ["RetryTries"], only: ["MovieGoesOn"] });
  expect("without PatientWhileFlowing: NoFalseAlarm", false, {
    flip: ["PatientWhileFlowing"],
    only: ["NoFalseAlarm"],
  });
  expect("without LetGoBeforePause: NotHeld", false, {
    flip: ["LetGoBeforePause"],
    only: ["NotHeld"],
  });
  expect("without HangUpAlways: MemoryReturns", false, {
    flip: ["HangUpAlways"],
    only: ["MemoryReturns"],
  });
  for (const bug of planted)
    expect(`planted ${bug}: RightBytes`, false, { flip: [bug], only: ["RightBytes"] });
}
process.exit(wrong ? 1 : 0);
