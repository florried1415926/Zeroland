// Plays a match against a real server, the way a browser would.
// Run from server/: npx tsx src/match.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2599;
const URL = `http://localhost:${PORT}`;
const theme = loadTheme("unit-circle");
const loc = (id: string) => theme.map.locations.find((l) => l.id === id)!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = defineServer({ rooms: { match: defineRoom(MatchRoom) }, greet: false, logger: { info() {}, warn() {}, error: console.error, debug() {} } } as any);
await server.listen(PORT);

function next<T>(room: Room, type: string, ms = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}
/** The correct answer for a question shown on screen, looked up from the bank by its text. */
function answerFor(q: QuestionMsg) {
  const bankQ = theme.questions.find((b) => b.text === q.text)!;
  assert.ok(bankQ, `unknown question: ${q.text}`);
  return bankQ;
}
async function open(room: Room, id: string) {
  const p = next<QuestionMsg>(room, "question");
  room.send("open", { locationId: id });
  return p;
}
async function answerCorrectly(room: Room, q: QuestionMsg) {
  const b = answerFor(q);
  const p = next<ResultMsg>(room, "result");
  room.send("answer", q.kind === "choice" ? { choice: q.choices!.indexOf(b.choices![0]) } : { text: b.answer });
  return p;
}
/** Walks to a point in small steps, like a browser sending its position 15 times a second. */
async function walkTo(room: Room, x: number, y: number) {
  const me = () => (room.state as any).players.get(room.sessionId);
  for (let i = 0; i < 200; i++) {
    const dx = x - me().x, dy = y - me().y, d = Math.hypot(dx, dy);
    if (d < 5) return;
    const step = Math.min(d, 18);
    room.send("move", { x: me().x + (dx / d) * step, y: me().y + (dy / d) * step });
    await sleep(70);
  }
}

const client = new Client(URL);
const near30 = { x: loc("loc-30").x - 60, y: loc("loc-30").y + 20 };
const room = await client.create("match", { name: "Tester", testSpawn: near30 });
await sleep(200);
assert.equal((room.state as any).phase, "lobby");
room.send("start");
await sleep(300);
const me = () => (room.state as any).players.get(room.sessionId);

// Start of the match
assert.equal((room.state as any).phase, "playing");
assert.equal(me().living, 10);
assert.equal(me().treasure, 0);
assert.ok((room.state as any).remainingMs > 410_000 && (room.state as any).remainingMs <= 420_000);

// Too far away: refused
{
  const denied = next<{ message: string }>(room, "denied");
  room.send("open", { locationId: "loc-210" });
  assert.match((await denied).message, /closer/);
}

// Teleporting is corrected
{
  const pos = next<{ x: number; y: number }>(room, "position");
  room.send("move", { x: 100, y: 100 });
  const p = await pos;
  assert.ok(Math.hypot(p.x - near30.x, p.y - near30.y) < 200, `server let the player teleport: ${JSON.stringify(p)} from ${JSON.stringify(near30)}`);
  await sleep(250); // let the corrected position arrive
  await walkTo(room, near30.x, near30.y);
}

// Fundamental question at Food · π/6: never sends the answer, choices are shuffled per open
let q = await open(room, "loc-30");
assert.equal(q.level, "fundamental");
assert.equal(q.kind, "choice");
assert.equal(q.choices!.length, 4);
assert.equal((q as any).answer, undefined, "answer leaked to the page");
assert.equal(q.reward, "+1 supply");

// A wrong answer shows the correct one and an explanation, then a different backup question
{
  const b = answerFor(q);
  const wrongIndex = q.choices!.findIndex((c) => c !== b.choices![0]);
  const resP = next<ResultMsg>(room, "result");
  room.send("answer", { choice: wrongIndex });
  const res = await resP;
  assert.equal(res.correct, false);
  assert.equal(res.correctAnswer, "π/4");
  assert.ok(res.explanation && res.explanation.length > 10);
  assert.equal(me().supplies, 0);
  const retry = await open(room, "loc-30");
  assert.equal(retry.isRetry, true);
  assert.equal(retry.level, "fundamental");
  assert.notEqual(retry.text, q.text, "the same question came back");
  const backup = answerFor(retry);
  assert.equal(backup.slot, "backup-living");
  assert.ok(!backup.avoidAt?.includes("loc-30"));
  const ok = await answerCorrectly(room, retry);
  assert.equal(ok.correct, true);
  assert.equal(ok.nextLevel, "medium");
}
await sleep(150);
assert.equal(me().living, 10);
assert.equal(me().supplies, 1);
assert.equal(me().progress.get("loc-30"), 1);

// Medium (exact math): an unreadable answer is refused without counting; another spelling is accepted
q = await open(room, "loc-30");
assert.equal(q.level, "medium");
assert.equal(q.kind, "math");
{
  const inv = next<{ message: string }>(room, "invalid");
  room.send("answer", { text: "-0.707" });
  assert.match((await inv).message, /decimal/);
  const resP = next<ResultMsg>(room, "result");
  room.send("answer", { text: "-sqrt(2)/2" });
  assert.equal((await resP).correct, true);
}
await sleep(150);
assert.equal(me().living, 14);
assert.equal(me().supplies, 2);

// Hard, then the location is finished
q = await open(room, "loc-30");
assert.equal(q.level, "hard");
const last = await answerCorrectly(room, q);
assert.equal(last.locationDone, true);
await sleep(150);
assert.equal(me().living, 19);
assert.equal(me().supplies, 3);
{
  const denied = next<{ message: string }>(room, "denied");
  room.send("open", { locationId: "loc-30" });
  assert.match((await denied).message, /every question/);
}

// Treasure at π/3 (next along the circle): +4 treasure for the fundamental question
await walkTo(room, loc("loc-60").x - 40, loc("loc-60").y + 40);
q = await open(room, "loc-60");
assert.equal(q.reward, "+4 treasure");
await answerCorrectly(room, q);
await sleep(150);
assert.equal(me().treasure, 4);
assert.equal(me().living, 19);

// Shelter at 2π/3: the fundamental question gives shelter
await walkTo(room, loc("loc-120").x + 40, loc("loc-120").y + 40);
q = await open(room, "loc-120");
assert.equal(q.reward, "shelter for the whole game");
await answerCorrectly(room, q);
await sleep(150);
assert.equal(me().hasShelter, true);

// While a question is open the player can't move
q = await open(room, "loc-120");
const before = { x: me().x, y: me().y };
room.send("move", { x: before.x + 30, y: before.y });
await sleep(200);
assert.equal(me().x, before.x);
room.send("close");
await room.leave();

// The match ends when the time runs out, and nothing can be opened after
{
  const short = await new Client(URL).create("match", { name: "Timer", testMatchSeconds: 2, testSpawn: near30 });
  await sleep(200);
  short.send("start");
  await sleep(2800);
  assert.equal((short.state as any).phase, "ceremony");
  assert.equal((short.state as any).remainingMs, 0);
  const denied = next<{ message: string }>(short, "denied");
  short.send("open", { locationId: "loc-30" });
  assert.match((await denied).message, /over/);
  await short.leave();
}

console.log("match tests passed");
await (server as any).gracefullyShutdown(false);
process.exit(0);
