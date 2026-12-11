// Reconnecting: a dropped connection keeps the player's place, scores and open question.
// Run from server/: npx tsx src/reconnect.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2596;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");
const loc30 = theme.map.locations.find((l) => l.id === "loc-30")!;
const near30 = { x: loc30.x - 60, y: loc30.y + 20 };

const server = defineServer({ rooms: { match: defineRoom(MatchRoom) }, greet: false, logger: { info() {}, warn() {}, error: console.error, debug() {} } } as any);
await server.listen(PORT);

const S = (r: Room) => r.state as any;
function next<T>(room: Room, type: string, ms = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}

const host = await new Client(URL).create("match", { name: "Host", testSpawn: { x: 1200, y: 1300 } });
const ben = await new Client(URL).joinById(host.roomId, { name: "Ben", testSpawn: near30 });
await sleep(200);
host.send("start");
await sleep(400);
assert.equal(S(host).phase, "playing");

// Ben earns a supply, then opens the medium question
ben.send("open", { locationId: "loc-30" });
let q = await next<QuestionMsg>(ben, "question");
const fund = theme.questions.find((b) => b.text === q.text)!;
ben.send("answer", { choice: q.choices!.indexOf(fund.choices![0]) });
assert.equal((await next<ResultMsg>(ben, "result")).correct, true);
ben.send("open", { locationId: "loc-30" });
q = await next<QuestionMsg>(ben, "question");
assert.equal(q.level, "medium");
await sleep(200);
const benId = ben.sessionId;
const before = { ...S(host).players.get(benId) };
assert.equal(before.supplies, 1);

// 1. A network blip: the page reconnects by itself, keeps its id, and gets its open question back
ben.reconnection.minUptime = 0;
const reconnected = new Promise<void>((r) => ben.onReconnect(() => r()));
void ben.leave(false); // close without consent, as a dropped connection would
await sleep(150);
assert.equal(S(host).players.get(benId)?.connected, false, "others should see Ben as disconnected");
assert.equal(S(host).players.get(benId)?.supplies, 1, "Ben's score should be kept while away");
await reconnected;
await sleep(200);
assert.equal(ben.sessionId, benId);
assert.equal(S(host).players.get(benId).connected, true);
// The rejoin pass changes after a reconnect: the page must keep the newest one (see GameApp saveSession)
const tokenAfterBlip = ben.reconnectionToken;
{
  const again = next<QuestionMsg>(ben, "question");
  ben.send("resume");
  const back = await again;
  assert.equal(back.text, q.text, "the same open question should come back");
  const b = theme.questions.find((x) => x.text === back.text)!;
  ben.send("answer", { text: b.answer });
  const res = await next<ResultMsg>(ben, "result");
  assert.equal(res.correct, true);
}
await sleep(200);
assert.equal(S(host).players.get(benId).supplies, 2);

// 2. After that blip, the tab is closed and opened again: a new page rejoins with the newest token
const token = ben.reconnectionToken;
assert.equal(token, tokenAfterBlip);
ben.reconnection.enabled = false;
void ben.leave(false);
await sleep(300);
assert.equal(S(host).players.get(benId)?.connected, false);
const ben2 = await new Client(URL).reconnect(token);
await sleep(300);
assert.equal(ben2.sessionId, benId);
assert.equal(S(ben2).phase, "playing");
assert.ok(S(ben2).remainingMs > 0, "the clock keeps running");
const me = S(ben2).players.get(benId);
assert.equal(me.supplies, 2);
assert.equal(me.living, 14);
assert.equal(me.progress.get("loc-30"), 2);
{
  const pos = next<{ x: number; y: number }>(ben2, "position");
  ben2.send("resume");
  const p = await pos;
  assert.ok(Math.hypot(p.x - me.x, p.y - me.y) < 1, "resume should send the player's position");
}

// 3. Leaving on purpose gives up the place; nobody can reconnect with the old token
await ben2.leave();
await sleep(300);
assert.equal(S(host).players.get(benId), undefined);
await assert.rejects(new Client(URL).reconnect(ben2.reconnectionToken));

// 4. A drop in the lobby keeps the place too (host stays host)
const lobbyHost = await new Client(URL).create("match", { name: "Lia" });
const lobbyMate = await new Client(URL).joinById(lobbyHost.roomId, { name: "Max" });
await sleep(200);
const liaId = lobbyHost.sessionId;
const lobbyToken = lobbyHost.reconnectionToken;
lobbyHost.reconnection.enabled = false;
void lobbyHost.leave(false);
await sleep(300);
assert.equal(S(lobbyMate).hostId, liaId, "a dropped host keeps the host role while reconnecting");
const liaBack = await new Client(URL).reconnect(lobbyToken);
await sleep(200);
assert.equal(liaBack.sessionId, liaId);
assert.equal(S(lobbyMate).players.get(liaId).connected, true);

for (const r of [host, lobbyMate, liaBack]) await r.leave();
console.log("reconnect tests passed");
await (server as any).gracefullyShutdown(false);
process.exit(0);
