// Survival rules: checkpoints, shelter check, living never below 0, the treasure lock.
// Run from server/: npx tsx src/survival.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import type { CheckpointMsg, QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2590;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");
const near = (id: string) => {
  const l = theme.map.locations.find((x) => x.id === id)!;
  const cx = theme.map.playground.x, cy = theme.map.playground.y;
  const d = Math.hypot(l.x - cx, l.y - cy);
  return { x: l.x - ((l.x - cx) / d) * 50, y: l.y - ((l.y - cy) / d) * 50 }; // just inside the circle from it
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
async function answerNext(room: Room, locationId: string) {
  room.send("open", { locationId });
  const q = await next<QuestionMsg>(room, "question");
  const b = theme.questions.find((x) => x.text === q.text)!;
  room.send("answer", q.kind === "choice" ? { choice: q.choices!.indexOf(b.choices![0]) } : { text: b.answer });
  return next<ResultMsg>(room, "result");
}

// A short match: 14 s, checkpoints 3, 6 and 9 s played, shelter check at 9 s (same as the last checkpoint, like 6:00)
const testSettings = { matchSeconds: 14, checkpointSeconds: [3, 6, 9], shelterCheckSeconds: 9 };
const careless = await new Client(URL).create("match", { name: "Careless", testSettings, testSpawn: near("loc-60") });
const prepared = await new Client(URL).joinById(careless.roomId, { name: "Prepared", testSpawn: near("loc-30") });
const sheltered = await new Client(URL).joinById(careless.roomId, { name: "Sheltered", testSpawn: near("loc-120") });
await sleep(200);

// The countdown-clock times are published in the lobby already: 14 s match → checkpoints at 0:11, 0:08, 0:05 left
assert.deepEqual([...S(careless).checkpointsLeftMs], [11000, 8000, 5000]);
assert.equal(S(careless).shelterCheckLeftMs, 5000);

const cpCareless: CheckpointMsg[] = [];
const cpPrepared: CheckpointMsg[] = [];
const cpSheltered: CheckpointMsg[] = [];
careless.onMessage("checkpoint", (m: CheckpointMsg) => cpCareless.push(m));
prepared.onMessage("checkpoint", (m: CheckpointMsg) => cpPrepared.push(m));
sheltered.onMessage("checkpoint", (m: CheckpointMsg) => cpSheltered.push(m));

careless.send("start");
await sleep(300);

// Prepared stocks up 3 supplies at food π/6 (fundamental, medium, hard) before the first checkpoint
assert.equal((await answerNext(prepared, "loc-30")).correct, true);
assert.equal((await answerNext(prepared, "loc-30")).correct, true);
assert.equal((await answerNext(prepared, "loc-30")).correct, true);
// Sheltered finds shelter
assert.equal((await answerNext(sheltered, "loc-120")).correct, true);
await sleep(200);
assert.equal(me(prepared).supplies, 3);
assert.equal(me(prepared).living, 19);
assert.equal(me(sheltered).hasShelter, true);

// Checkpoint 1 (clock 0:11)
await sleep(3300 - 1000);
await sleep(600);
assert.equal(cpCareless.length, 1, "careless should have had checkpoint 1");
assert.deepEqual(cpCareless[0], { clock: "0:11", usedSupply: false, supplyLoss: 3, shelterLoss: 0, shelterOk: false, living: 7, treasureLocked: false });
assert.deepEqual(cpPrepared[0], { clock: "0:11", usedSupply: true, supplyLoss: 0, shelterLoss: 0, shelterOk: false, living: 19, treasureLocked: false });
assert.equal(me(prepared).supplies, 2);
assert.deepEqual([...S(careless).checkpointsLeftMs], [8000, 5000]);

// Careless still has points, so treasure opens
{
  careless.send("open", { locationId: "loc-60" });
  await next<QuestionMsg>(careless, "question");
  careless.send("close");
}

// Checkpoints 2 (0:08) and 3 with the shelter check (0:05)
// Waits for the checkpoint messages rather than a fixed time, so a busy machine doesn't break the test
const until = async (ok: () => boolean, ms: number) => { for (const end = Date.now() + ms; !ok() && Date.now() < end; ) await sleep(50); };
await until(() => cpCareless.length >= 2 && cpPrepared.length >= 2 && cpSheltered.length >= 2, 6000);
assert.equal(cpCareless.length, 2);
assert.equal(cpCareless[1].living, 4);
await until(() => cpCareless.length >= 3 && cpPrepared.length >= 3 && cpSheltered.length >= 3, 6000);
await sleep(100);
assert.equal(cpCareless.length, 3);
// Supply −3 (4 → 1), then shelter −3, but living never goes below 0
assert.deepEqual(cpCareless[2], { clock: "0:05", usedSupply: false, supplyLoss: 3, shelterLoss: 1, shelterOk: false, living: 0, treasureLocked: true });
assert.equal(me(careless).living, 0);
assert.equal(me(careless).treasureLocked, true);
// Prepared used its last supplies: 3 bought, 3 used; no shelter: −3
assert.deepEqual(cpPrepared.map((m) => m.usedSupply), [true, true, true]);
assert.equal(cpPrepared[2].shelterLoss, 3);
assert.equal(me(prepared).living, 16);
assert.equal(me(prepared).supplies, 0);
// Sheltered had no supplies (−3 ×3) but shelter: no shelter loss
assert.deepEqual(cpSheltered.map((m) => m.supplyLoss), [3, 3, 3]);
assert.equal(cpSheltered[2].shelterLoss, 0);
assert.equal(cpSheltered[2].shelterOk, true);
assert.equal(me(sheltered).living, 1);
assert.equal(S(careless).shelterCheckLeftMs, -1);
assert.equal(S(careless).checkpointsLeftMs.length, 0);

// The lock: treasure refuses; a living resource unlocks it, even with 0 points from it
{
  const denied = next<{ message: string }>(careless, "denied");
  careless.send("open", { locationId: "loc-60" });
  assert.match((await denied).message, /locked/i);
}
const unlockAt = near("loc-45");
for (let i = 0; i < 40 && Math.hypot(me(careless).x - unlockAt.x, me(careless).y - unlockAt.y) > 5; i++) {
  const p = me(careless), dx = unlockAt.x - p.x, dy = unlockAt.y - p.y, d = Math.hypot(dx, dy), step = Math.min(d, 18);
  careless.send("move", { x: p.x + (dx / d) * step, y: p.y + (dy / d) * step });
  await sleep(70);
}
const res = await answerNext(careless, "loc-45"); // water π/4, fundamental: 0 points, +1 supply
assert.equal(res.correct, true);
await sleep(200);
assert.equal(me(careless).living, 0);
assert.equal(me(careless).treasureLocked, false);
console.log("survival tests passed");
for (const r of [careless, prepared, sheltered]) await r.leave();
await (server as any).gracefullyShutdown(false);
process.exit(0);
