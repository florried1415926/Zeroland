// Treasure Rush: scattered resources, one question each, first come first served.
// Run from server/: npx tsx src/rush.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import { resultsStore } from "./results.js";
import { isBlocked } from "../../shared/movement.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2593;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");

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
const pickups = (r: Room) => [...S(r).pickups.entries()].map(([id, p]: [string, any]) => ({ id, ...p.toJSON() }));
async function goTo(r: Room, id: string) {
  const p = S(r).pickups.get(id);
  r.send("testTeleport", { x: p.x + 10, y: p.y });
  await sleep(120);
}
function answerFor(q: QuestionMsg, right: boolean) {
  const b = theme.questions.find((x) => x.text === q.text && (x.code ?? "") === (q.code ?? ""))!;
  if (q.kind === "choice") {
    const i = q.choices!.indexOf(b.choices![0]);
    return { choice: right ? i : (i + 1) % q.choices!.length };
  }
  return { text: right ? b.answer : "12345" };
}
const denied = (r: Room) => next<{ message: string }>(r, "denied");

// 20 s match: the second wave drops at 10 s played; resources held for 2 s at most
const testSettings = { matchSeconds: 20, checkpointSeconds: [15, 16, 17], shelterCheckSeconds: 17, warningSeconds: 18, teleportSeconds: 19 };
const ana = await new Client(URL).create("match", { name: "Ana", mode: "rush", testSettings, testHoldSeconds: 2 });
const ben = await new Client(URL).joinById(ana.roomId, { name: "Ben" });
const cal = await new Client(URL).joinById(ana.roomId, { name: "Cal" });
await sleep(200);
assert.equal(S(ana).mode, "rush");
assert.equal(S(ana).pickups.size, 0, "nothing on the ground in the lobby");
ana.send("start");
await sleep(400);

// 36 resources, 3 per location, one per level of each type, on open ground, apart, away from the gathering place
const first = pickups(ana);
assert.equal(first.length, 36);
for (const type of ["food", "water", "shelter", "treasure"]) {
  for (const level of [0, 1, 2]) assert.equal(first.filter((p) => p.type === type && p.level === level).length, 3, `${type} level ${level}`);
}
const g = theme.map.playground;
for (const p of first) {
  assert.ok(!isBlocked(p, theme.map), `pickup ${p.id} on an obstacle`);
  assert.ok(Math.hypot(p.x - g.x, p.y - g.y) > g.r + 80, `pickup ${p.id} too near the gathering place`);
  assert.equal(p.taken, false);
}
const minGap = Math.min(...first.flatMap((a, i) => first.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
assert.ok(minGap > 70, `resources too close together (${minGap})`);
assert.ok(S(ana).waveLeftMs === 10000, `wave time ${S(ana).waveLeftMs}`);

// Too far away: refused
const food = first.find((p) => p.type === "food" && p.level === 1)!;
ana.send("testTeleport", { x: food.x + 400, y: food.y });
await sleep(100);
ana.send("open", { locationId: food.id });
assert.match((await denied(ana)).message, /closer/);

// Ana opens it: it's locked with her name, Ben can't take it
await goTo(ana, food.id);
await goTo(ben, food.id);
ana.send("open", { locationId: food.id });
const qa = await next<QuestionMsg>(ana, "question");
assert.equal(qa.level, "medium");
assert.equal(qa.holdSeconds, 2);
await sleep(100);
assert.equal(S(ben).pickups.get(food.id).holderName, "Ana");
ben.send("open", { locationId: food.id });
assert.match((await denied(ben)).message, /Ana is answering/);

// Ana gets it wrong: free again at once for Ben, but never again for Ana
ana.send("answer", answerFor(qa, false));
const ra = await next<ResultMsg>(ana, "result");
assert.equal(ra.correct, false);
assert.ok(ra.explanation !== undefined && ra.correctAnswer);
assert.match(ra.note!, /back on the ground/);
await sleep(100);
assert.equal(S(ben).pickups.get(food.id).holder, "");
ana.send("open", { locationId: food.id });
assert.match((await denied(ana)).message, /already tried/);

// Ben gets it right: +4 living, +1 supply, and it's gone for everyone
ben.send("open", { locationId: food.id });
const qb = await next<QuestionMsg>(ben, "question");
assert.equal(qb.text, qa.text, "the same question stays with the resource");
ben.send("answer", answerFor(qb, true));
const rb = await next<ResultMsg>(ben, "result");
assert.equal(rb.correct, true);
await sleep(100);
assert.equal(me(ben).living, 14);
assert.equal(me(ben).supplies, 1);
assert.equal(S(cal).pickups.get(food.id).taken, true);
await goTo(cal, food.id);
cal.send("open", { locationId: food.id });
assert.match((await denied(cal)).message, /already collected/);

// Closing a question gives it up: free for others, no second try
const water = first.find((p) => p.type === "water" && p.level === 0)!;
await goTo(cal, water.id);
cal.send("open", { locationId: water.id });
await next<QuestionMsg>(cal, "question");
cal.send("close");
await sleep(100);
assert.equal(S(cal).pickups.get(water.id).holder, "");
cal.send("open", { locationId: water.id });
assert.match((await denied(cal)).message, /already tried/);

// Any level of shelter gives shelter (hard: +5 living)
const shelter = first.find((p) => p.type === "shelter" && p.level === 2)!;
await goTo(cal, shelter.id);
cal.send("open", { locationId: shelter.id });
const qs = await next<QuestionMsg>(cal, "question");
cal.send("answer", answerFor(qs, true));
assert.equal((await next<ResultMsg>(cal, "result")).correct, true);
await sleep(100);
assert.equal(me(cal).hasShelter, true);
assert.equal(me(cal).living, 15);

// Treasure: +6 at hard
const gold = first.find((p) => p.type === "treasure" && p.level === 2)!;
await goTo(ana, gold.id);
ana.send("open", { locationId: gold.id });
const qg = await next<QuestionMsg>(ana, "question");
ana.send("answer", answerFor(qg, true));
assert.equal((await next<ResultMsg>(ana, "result")).correct, true);
await sleep(100);
assert.equal(me(ana).treasure, 6);

// Out of time: after 2 s the resource drops back and the holder gets "cancelled"
const slow = first.find((p) => p.type === "water" && p.level === 2)!;
await goTo(ben, slow.id);
ben.send("open", { locationId: slow.id });
await next<QuestionMsg>(ben, "question");
const cancelled = await next<{ message: string }>(ben, "cancelled", 4000);
assert.match(cancelled.message, /Time's up/);
assert.equal(S(ben).pickups.get(slow.id).holder, "");
ben.send("open", { locationId: slow.id });
assert.match((await denied(ben)).message, /already tried/);

// Leaving mid-question releases the resource
const left = first.find((p) => p.type === "treasure" && p.level === 0)!;
await goTo(cal, left.id);
cal.send("open", { locationId: left.id });
await next<QuestionMsg>(cal, "question");
await sleep(100);
assert.equal(S(ana).pickups.get(left.id).holderName, "Cal");
await cal.leave(true);
await sleep(200);
assert.equal(S(ana).pickups.get(left.id).holder, "");

// The second wave at halfway: 18 more (3 each of food, water, shelter; 9 treasure), one of each level per type
const wave = next<{ count: number }>(ana, "wave", 9000);
assert.equal((await wave).count, 18);
await sleep(100);
const all = pickups(ana);
assert.equal(all.length, 54);
const second = all.filter((p) => p.id.startsWith("b"));
for (const type of ["food", "water", "shelter"]) {
  for (const level of [0, 1, 2]) assert.equal(second.filter((p) => p.type === type && p.level === level).length, 1, `wave ${type} ${level}`);
}
assert.equal(second.filter((p) => p.type === "treasure").length, 9);
assert.equal(S(ana).waveLeftMs, -1);

// The match ends normally; the next round starts with a fresh set
await next(ana, "review", 15000).catch(() => {});
await sleep(300);
assert.equal(S(ana).phase, "ceremony");
// The saved match says it was Treasure Rush (no class code: kept under teacher "")
const saved = (await (await resultsStore()).listMatches("")).find((m) => m.code === S(ana).code);
assert.equal(saved?.mode, "rush");

await ana.leave(); await ben.leave();

// Every built-in world: 36 resources on reachable open ground, spread out, several times over
for (const themeId of ["unit-circle", "oops-loops", "right-angle"]) {
  const t = loadTheme(themeId);
  for (let round = 0; round < 3; round++) {
    const host = await new Client(URL).create("match", { name: "Host", mode: "rush", themeId, testSettings });
    host.send("start");
    await sleep(400);
    const ps = pickups(host);
    assert.equal(ps.length, 36, themeId);
    for (const p of ps) assert.ok(!isBlocked(p, t.map, 10), `${themeId}: ${p.id} on an obstacle`);
    const gap = Math.min(...ps.flatMap((a, i) => ps.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    assert.ok(gap > 70, `${themeId}: resources too close together (${Math.round(gap)})`);
    console.log(`  ${themeId}: closest two resources ${Math.round(gap)} px apart`);
    await host.leave();
  }
}
await server.gracefullyShutdown(false).catch(() => {});
console.log("rush: all checks passed");
process.exit(0);
