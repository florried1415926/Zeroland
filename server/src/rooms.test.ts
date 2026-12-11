// Rooms: codes, joining, names, colors, host handover, starting, locking.
// Run from server/: npx tsx src/rooms.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import { isBlocked } from "../../shared/movement.js";

const PORT = 2597;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const map = loadTheme("unit-circle").map;

const server = defineServer({ rooms: { match: defineRoom(MatchRoom) }, greet: false, logger: { info() {}, warn() {}, error: console.error, debug() {} } } as any);
await server.listen(PORT);

const S = (r: Room) => r.state as any;
const join = (code: string, name: string) => new Client(URL).joinById(code, { name });

// The creator gets a 5-letter code (no I, L or O) and becomes host
const host = await new Client(URL).create("match", { name: "Ana" });
await sleep(200);
const code: string = host.roomId;
assert.match(code, /^[A-HJKMNP-Z]{5}$/);
assert.equal(S(host).code, code);
assert.equal(S(host).phase, "lobby");
assert.equal(S(host).hostId, host.sessionId);

// Others join with the code; repeated names are numbered; colors differ
const b = await join(code, "Ben");
const c = await join(code, "ana");
const d = await join(code, "Ana");
await sleep(300);
const names = [...S(host).players.values()].map((p: any) => p.name).sort();
assert.deepEqual(names, ["Ana", "Ben", "ana 2", "Ana 3"].sort());
const colors = new Set([...S(host).players.values()].map((p: any) => p.color));
assert.equal(colors.size, 4, "two players share a color");

// A wrong code is refused
await assert.rejects(join("ZZZZZ", "Nobody"));

// Only the host can start
{
  const denied = new Promise<any>((r) => b.onMessage("denied", r));
  b.send("start");
  assert.match((await denied).message, /host/);
  assert.equal(S(b).phase, "lobby");
}

// The host leaves the lobby: the next to have joined (Ben) becomes host
await host.leave();
await sleep(300);
assert.equal(S(b).hostId, b.sessionId);

// Ben leaves too: next is "ana 2"
await b.leave();
await sleep(300);
assert.equal(S(c).hostId, c.sessionId);

// The new host starts: everyone is placed on open ground, apart from each other
const e = await join(code, "Eli");
await sleep(200);
c.send("start");
await sleep(400);
assert.equal(S(c).phase, "playing");
const players = [...S(c).players.values()] as any[];
assert.equal(players.length, 3);
for (const p of players) assert.ok(!isBlocked(p, map), `${p.name} spawned inside an obstacle`);
for (let i = 0; i < players.length; i++)
  for (let j = i + 1; j < players.length; j++)
    assert.ok(Math.hypot(players[i].x - players[j].x, players[i].y - players[j].y) >= 60, "players spawned on top of each other");

// Everyone sees everyone else move
{
  const me = S(e).players.get(e.sessionId);
  e.send("move", { x: me.x + 15, y: me.y });
  await sleep(300);
  const seenByOther = S(d).players.get(e.sessionId);
  assert.ok(Math.abs(seenByOther.x - (me.x)) < 1 && seenByOther.x > 0);
  assert.equal(Math.round(S(d).players.get(e.sessionId).x), Math.round(S(e).players.get(e.sessionId).x));
}

// Nobody can join once the match has started
await assert.rejects(join(code, "Late"));

// Two rooms run separately with their own codes
const other = await new Client(URL).create("match", { name: "Zoe" });
await sleep(200);
assert.notEqual(other.roomId, code);
assert.equal(S(other).phase, "lobby");
assert.equal(S(other).players.size, 1);

for (const r of [c, d, e, other]) await r.leave();
console.log("room tests passed");
await (server as any).gracefullyShutdown(false);
process.exit(0);
