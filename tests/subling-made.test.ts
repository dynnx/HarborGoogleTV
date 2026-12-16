import assert from "node:assert/strict";
import test, { mock } from "node:test";
import {
  DraftTimes,
  MadeSession,
  readUntil,
  type Ears,
  type EarsEvent,
  type EarsStart,
  type MadePicture,
  type MadeTexts,
} from "../src/lib/subling/made";

const texts = new Proxy({}, { get: (_, name) => () => String(name) }) as MadeTexts;

function fixture(options: {
  picture?: Partial<MadePicture>;
  base?: number;
  sound?: string;
  installed?: boolean;
  yes?: boolean;
  connections?: number;
}) {
  mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000_000 });
  const picture: MadePicture = {
    live: false,
    position: 0,
    duration: 3000,
    buffered: 30,
    paused: false,
    waiting: false,
    broken: false,
    ...options.picture,
  };
  const jobs: { start: EarsStart; tell: (e: EarsEvent) => void; allowed: number; on: boolean }[] =
    [];
  const ears: Ears = {
    check: async () => ({ ok: true, installed: options.installed ?? true }),
    start: async (start, tell) => void jobs.push({ start, tell, allowed: start.allow, on: true }),
    allow: (id, seconds) => {
      for (const job of jobs) if (job.start.id === id) job.allowed = seconds;
    },
    stop: (id) => {
      for (const job of jobs) if (job.start.id === id) job.on = false;
    },
  };
  const told: Record<string, unknown>[] = [];
  let questions = 0;
  const session = new MadeSession(
    ears,
    {
      picture: () => picture,
      media: () => ({ url: "file.mkv" }),
      audio: () => ({ index: 1, lang: options.sound }),
      startTime: async () => options.base ?? 0,
      connections: async () => options.connections ?? null,
      mayDownload: async () => {
        questions++;
        return options.yes ?? false;
      },
    },
    texts,
    (message) => told.push(message as Record<string, unknown>),
  );
  // In steps: Node's clock shows the end of a tick to every timer inside it.
  const pass = (ms: number) => {
    for (let left = ms; left > 0; left -= 100) mock.timers.tick(Math.min(100, left));
  };
  const of = (type: string) => told.filter((message) => message.type === type);
  return { session, picture, jobs, told, of, pass, questions: () => questions };
}

const words = (from: number, to: number, text = "Bonjour", final = true): EarsEvent => ({
  type: "words",
  final,
  from,
  to,
  words: [[text, from, to]],
});

test.afterEach(() => mock.timers.reset());

test("a film is read ahead, with words at the picture's own times", async () => {
  const f = fixture({ picture: { position: 60 }, base: 1000, sound: "fra" });
  await f.session.start("fr", true);
  const [job] = f.jobs;
  assert.equal(job.start.start, 60);
  assert.equal(job.start.audioIndex, 1);
  job.tell({ type: "opened", at: 1060 });
  job.tell({ type: "read", seconds: 30, until: 1090 });
  job.tell(words(1070, 1072));
  assert.deepEqual(f.of("text")[0].words, [["Bonjour", 70, 72]]);
  assert.equal(f.of("state").at(-1)?.ahead, true);
  f.pass(100);
  assert.equal(job.allowed, 75, "75 seconds ahead of the picture");
  f.picture.position = 80;
  f.pass(100);
  assert.equal(job.allowed, 95);
  f.session.stop();
  assert.equal(job.on, false);
});

test("a jump reads from there, and one back to a place already read does not", async () => {
  const f = fixture({});
  await f.session.start("fr", true);
  f.jobs[0].tell({ type: "opened", at: 0 });
  f.jobs[0].tell({ type: "read", seconds: 75, until: 75 });
  f.picture.position = 600;
  f.pass(100);
  assert.equal(f.jobs.length, 2);
  assert.equal(f.jobs[0].on, false);
  assert.equal(f.jobs[1].start.start, 600);
  f.jobs[1].tell({ type: "opened", at: 600 });
  f.jobs[1].tell({ type: "read", seconds: 40, until: 640 });
  f.picture.position = 10;
  f.pass(500);
  assert.equal(f.jobs.length, 2, "its lines are there already");
  f.picture.position = 60;
  f.pass(100);
  assert.equal(f.jobs[2].start.start, 75, "goes on where the first part ended");
});

test("the sound waits while the picture is short of data, and gives up after several times", async () => {
  const f = fixture({});
  await f.session.start("fr", true);
  f.jobs[0].tell({ type: "opened", at: 0 });
  f.jobs[0].tell({ type: "read", seconds: 30, until: 30 });
  for (let i = 0; i < 4; i++) {
    Object.assign(f.picture, { waiting: true, buffered: 0 });
    f.pass(100);
    assert.equal(f.jobs[0].allowed, 0);
    f.pass(3000);
    Object.assign(f.picture, { waiting: false, buffered: 20 });
    f.pass(200);
  }
  assert.equal(f.of("error")[0].message, "slow");
  assert.equal(f.jobs[0].on, false);
});

test("live words wait for the picture, and only the newest draft is used", async () => {
  const f = fixture({ picture: { live: true, position: 100, duration: 0 }, base: 5000 });
  await f.session.start("fr", true);
  const [job] = f.jobs;
  job.tell({ type: "opened", at: 5095 });
  job.tell({ type: "read", seconds: 10, until: 5105 });
  assert.equal(f.of("heard")[0].until, 105);
  job.tell(words(5100, 5103, "Bon", false));
  f.pass(30);
  job.tell(words(5100, 5104, "Bonjour à", false));
  f.pass(100);
  assert.equal(f.of("text").length, 0, "not said yet");
  f.picture.position = 103.9;
  f.pass(100);
  assert.equal(f.of("text").length, 1);
  assert.deepEqual(
    (f.of("text")[0].words as unknown[][]).map(([text]) => text),
    ["Bonjour", " à"],
  );
  assert.equal(f.of("text")[0].final, false);
});

test("a channel whose clock differs is lined up at the live edge", async () => {
  const f = fixture({ picture: { live: true, position: 20, buffered: 6, duration: 0 } });
  await f.session.start("fr", true);
  const [job] = f.jobs;
  job.tell({ type: "opened", at: 80_000 });
  job.tell({ type: "read", seconds: 10, until: 80_010 });
  job.tell(words(80_001, 80_004));
  f.pass(7000);
  const [first] = f.of("text");
  assert.deepEqual(first.words, [["Bonjour", 17, 20]]);
});

test("a channel with one connection, another language and a no are left alone", async () => {
  const one = fixture({ picture: { live: true }, connections: 1 });
  await one.session.start("fr", true);
  assert.equal(one.of("error")[0].message, "oneConnection");
  assert.equal(one.jobs.length, 0);
  mock.timers.reset();

  const english = fixture({ sound: "eng" });
  await english.session.start("fr", true);
  assert.equal(english.of("error")[0].message, "otherSound");
  mock.timers.reset();

  const refused = fixture({ installed: false, yes: false });
  await refused.session.start("fr", true);
  assert.equal(refused.questions(), 1);
  assert.deepEqual(
    refused.told.map((message) => message.type),
    ["off"],
  );
  assert.equal(refused.jobs.length, 0);
});

test("a picture that breaks off right after the second connection gets it back", async () => {
  const f = fixture({ picture: { live: true, position: 5 } });
  await f.session.start("fr", true);
  f.jobs[0].tell({ type: "opened", at: 5 });
  f.picture.broken = true;
  f.pass(200);
  assert.equal(f.of("error")[0].message, "oneConnection");
  assert.equal(f.jobs[0].on, false);
});

test("draft words keep their place as the line grows", () => {
  const drafts = new DraftTimes("fr");
  const first = drafts.of("Bonjour à", 10, 9);
  const next = drafts.of("Bonjour à tous", 11, 9);
  assert.deepEqual(next.slice(0, 2), first);
  assert.equal(next[2][2], 11);
  assert.equal(new DraftTimes("ja").of("こんにちは", 5, 4).length, 5);
});

test("what was read in parts counts as one when they touch", () => {
  const ranges = [
    { from: 0, until: 50 },
    { from: 50.2, until: 90 },
    { from: 200, until: 260 },
  ];
  assert.equal(readUntil(ranges, 10), 90);
  assert.equal(readUntil(ranges, 100), 100);
  assert.equal(readUntil(ranges, 210), 260);
});
