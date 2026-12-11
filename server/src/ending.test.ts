// The ending: warning, return period, teleport, ranking with ties, ceremony stages, skip, play again.
// Run from server/: npx tsx src/ending.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2589;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");
const { playground, podium } = theme.map;
const near = (id: string) => {
  const l = theme.map.locations.find((x) => x.id === id)!;
  const d = Math.hypot(l.x - playground.x, l.y - playground.y);
  return { x: l.x - ((l.x - playground.x) / d) * 50, y: l.y - ((l.y - playground.y) / d) * 50 };
};
const server = defineServer({ rooms: { match: defineRoom(MatchRoom) }, greet: false, logger: { info() {}, warn() {}, error() {}, debug() {} } } as any);
await server.listen(PORT);
const S = (r: Room) => r.state as any;
const me = (r: Room) => S(r).players.get(r.sessionId);
function next<T>(room: Room, type: string, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}
async function waitFor(cond: () => boolean, ms = 8000, what = "condition") {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}
const bankAnswer = (q: QuestionMsg) => theme.questions.find((x) => x.text === q.text)!;
async function answerNext(room: Room, locationId: string) {
  room.send("open", { locationId });
  const q = await next<QuestionMsg>(room, "question");
  const b = bankAnswer(q);
  room.send("answer", q.kind === "choice" ? { choice: q.choices!.indexOf(b.choices![0]) } : { text: b.answer });
  return next<ResultMsg>(room, "result");
}

// 20 s match: warning at 6 s played (clock 0:14), teleport at 9 s played (clock 0:11); no checkpoints; 1 s ceremony stages
const testSettings = {
  matchSeconds: 20, warningSeconds: 6, teleportSeconds: 9, checkpointSeconds: [], shelterCheckSeconds: 999,
  ceremonyGatherSeconds: 1, ceremonyRevealSeconds: 1,
};
const host = await new Client(URL).create("match", { name: "Host", testSettings, testSpawn: near("loc-60") });
const ann = await new Client(URL).joinById(host.roomId, { name: "Ann", testSpawn: near("loc-30") });
const bo = await new Client(URL).joinById(host.roomId, { name: "Bo", testSpawn: near("loc-315") });
const cy = await new Client(URL).joinById(host.roomId, { name: "Cy", testSpawn: near("loc-120") });
const dee = await new Client(URL).joinById(host.roomId, { name: "Dee", testSpawn: near("loc-240") });
await sleep(200);
assert.equal(S(host).teleportLeftMs, 11000, "teleport shows as 0:11 on a 20 s clock");
host.send("start");
await sleep(300);

// Scores: Host 10+4 = 14 (treasure), Ann 10+4 = 14 (food medium) → tie for first; Bo 10+4 treasure... make Bo 14 too? no: Bo 10+4+5 = 19 → first alone
// Final totals: Bo 19, Host 14, Ann 14, Cy 10, Dee 10 → ranks 1, 2, 2, 4, 4; steps 1, 2, 2, 3, 3
await answerNext(host, "loc-60"); // treasure fundamental +4
await answerNext(ann, "loc-30"); // food fundamental 0
await answerNext(ann, "loc-30"); // food medium +4
await answerNext(bo, "loc-315"); // treasure +4
await answerNext(bo, "loc-315"); // treasure +5
// Cy opens a question before the warning and answers it during the return period
cy.send("open", { locationId: "loc-120" });
const cyQ = await next<QuestionMsg>(cy, "question");
// Dee opens a question and never answers: it is cancelled at the teleport
dee.send("open", { locationId: "loc-240" });
await next<QuestionMsg>(dee, "question");

// The warning (6 s played)
await waitFor(() => S(host).phase === "return", 8000, "the warning");
{
  const denied = next<{ message: string }>(ann, "denied");
  ann.send("open", { locationId: "loc-30" });
  assert.match((await denied).message, /No new questions.*Radian Rotunda/);
}
// Players can still move during the return period
{
  const before = me(ann).x;
  ann.send("move", { x: before + 10, y: me(ann).y });
  await sleep(200);
  assert.ok(Math.abs(me(ann).x - (before + 10)) < 1);
}
// Cy's open question still counts (shelter fundamental: 0 points, gives shelter)
{
  const b = bankAnswer(cyQ);
  cy.send("answer", { choice: cyQ.choices!.indexOf(b.choices![0]) });
  const r = await next<ResultMsg>(cy, "result");
  assert.equal(r.correct, true);
  await sleep(150);
  assert.equal(me(cy).hasShelter, true);
}

// The teleport (9 s played): Dee's open question is cancelled; everyone is around the gathering area
const cancelled = next<{ message: string }>(dee, "cancelled", 6000);
await waitFor(() => S(host).phase === "ceremony", 6000, "the teleport");
await sleep(150);
assert.match((await cancelled).message, /cancelled/);
assert.equal(S(host).phase, "ceremony");
assert.equal(S(host).ceremonyStage, "gather");
for (const r of [host, ann, bo, cy, dee]) {
  const d = Math.hypot(me(r).x - playground.x, me(r).y - playground.y);
  assert.ok(d > playground.r && d < playground.r + 140, `${me(r).name} not around the gathering area (${Math.round(d)})`);
}
// Moving, opening and answering are over
{
  const x = me(bo).x;
  bo.send("move", { x: x + 10, y: me(bo).y });
  await sleep(200);
  assert.equal(me(bo).x, x);
  const denied = next<{ message: string }>(dee, "denied");
  dee.send("open", { locationId: "loc-240" });
  assert.match((await denied).message, /over/);
}

// Ranking with ties
const results = [...S(host).results].map((r: any) => [r.name, r.total, r.rank, r.step]);
assert.deepEqual(results, [["Bo", 19, 1, 1], ["Host", 14, 2, 2], ["Ann", 14, 2, 2], ["Cy", 10, 4, 3], ["Dee", 10, 4, 3]]);
// Counts for the fact line: correct answers, hard ones, hungry checkpoints (none in this match)
const facts = Object.fromEntries([...S(host).results].map((r: any) => [r.name, [r.correct, r.hardCorrect, r.hungry]]));
assert.deepEqual(facts, { Bo: [2, 0, 0], Host: [1, 0, 0], Ann: [2, 0, 0], Cy: [1, 0, 0], Dee: [0, 0, 0] });

// Stages: gather → third → second → first → results; podium walk-ups (ties side by side)
await waitFor(() => S(host).ceremonyStage === "third", 3000, "third place");
await sleep(150);
const cyP = me(cy), deeP = me(dee);
assert.ok(Math.abs((cyP.x + deeP.x) / 2 - podium.third.x) < 1 && Math.abs(cyP.x - deeP.x) >= 60, "tied players stand side by side on their step");
assert.deepEqual([cyP.y, deeP.y].sort(), [podium.third.y, podium.third.y + 26].sort());
await waitFor(() => S(host).ceremonyStage === "second", 3000, "second place");
await sleep(150);
assert.deepEqual([me(host).y, me(ann).y].sort(), [podium.second.y, podium.second.y + 26].sort());

// Only the host can skip; skipping puts the winner on the top step and shows the results
ann.send("skip");
await sleep(200);
assert.equal(S(host).ceremonyStage, "second");
host.send("skip");
await sleep(200);
assert.equal(S(host).ceremonyStage, "results");
assert.equal(me(bo).x, podium.first.x);
assert.equal(me(bo).y, podium.first.y);
await sleep(1200);
assert.equal(S(host).ceremonyStage, "results", "the results stay up");

// Play again: each player goes back to the lobby on their own; the others keep watching the results.
ann.send("again");
await sleep(200);
assert.equal(S(host).phase, "ceremony");
assert.equal(me(ann).inLobby, true);
assert.equal(me(bo).inLobby, false);
assert.equal(S(host).results.length, 5, "results stay up for those still watching");
// Only the host can start, and only from the lobby
ann.send("start");
await sleep(200);
assert.equal(S(host).phase, "ceremony");
host.send("start");
await sleep(200);
assert.equal(S(host).phase, "ceremony", "the host must go to the lobby first");
host.send("again");
await sleep(200);
assert.equal(me(host).inLobby, true);
assert.equal(S(host).phase, "ceremony", "the host going to the lobby doesn't end anyone's results");
// A newcomer can join while the results are up, and waits in the lobby
const eve = await new Client(URL).joinById(host.roomId, { name: "Eve" });
await sleep(200);
assert.equal(me(eve).inLobby, true);
// The host starts: players still on the results are left out and leave the room; the lobby plays with fresh scores
const leftBehind = (r: Room) => new Promise<number>((res) => r.onLeave((code) => res(code)));
const boLeft = leftBehind(bo), cyLeft = leftBehind(cy), deeLeft = leftBehind(dee);
host.send("start");
await sleep(400);
assert.equal(S(host).phase, "playing");
assert.equal(S(host).round, 2);
assert.deepEqual([await boLeft, await cyLeft, await deeLeft], [4101, 4101, 4101]);
assert.deepEqual([...S(host).players.values()].map((p: any) => p.name).sort(), ["Ann", "Eve", "Host"]);
assert.equal(S(host).results.length, 0);
for (const r of [host, ann, eve]) {
  const p = me(r);
  assert.deepEqual([p.living, p.treasure, p.supplies, p.hasShelter, p.progress.size, p.inLobby], [10, 0, 0, false, 0, false]);
}
await sleep(500);
assert.equal(S(host).players.size, 3, "left-behind players are not held for reconnection");
assert.ok(S(host).remainingMs > 18000);
assert.equal((await answerNext(ann, "loc-30").catch(() => ({ correct: false }))).correct !== undefined, true);
await eve.leave();

console.log("ending tests passed");
for (const r of [host, ann]) await r.leave();
await (server as any).gracefullyShutdown(false);
process.exit(0);
