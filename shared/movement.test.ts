// Run: npx tsx shared/movement.test.ts   (from the repository root, or via `npm test`)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { MapData } from "./mapTypes.js";
import { stepMovement, isBlocked, randomSpawn, nearestLocation, resolveCollisions, PLAYER_RADIUS } from "./movement.js";

const map: MapData = JSON.parse(readFileSync(new URL("./maps/unit-circle.json", import.meta.url), "utf8"));

// 1. Walking straight into an obstacle stops at its edge instead of passing through.
// (Use one with nothing else nearby, so the test isn't about sliding between neighbours.)
const round = map.obstacles.filter((ob) => ob.r !== undefined);
const size = (q: { r?: number; w?: number; h?: number }) => q.r ?? Math.hypot(q.w ?? 0, q.h ?? 0) / 2;
const o = round.find((ob) => map.obstacles.every((q) => q === ob || Math.hypot(q.x - ob.x, q.y - ob.y) > size(q) + ob.r! + 250))!;
assert.ok(o, "the map has an obstacle with room around it");
let p = { x: o.x - o.r! - PLAYER_RADIUS - 100, y: o.y };
for (let i = 0; i < 200; i++) p = stepMovement(p, { x: 1, y: 0 }, 1 / 60, map);
assert.ok(Math.hypot(p.x - o.x, p.y - o.y) >= o.r! + PLAYER_RADIUS - 0.01, "player went inside an obstacle");
assert.ok(p.x < o.x, "player tunneled through an obstacle");

// 1b. The largest round obstacle (the pendulum's bob) is solid from every side.
const lakeCentre = round.reduce((big, ob) => (ob.r! > big.r! ? ob : big));
for (let k = 0; k < 16; k++) {
  const t = (k / 16) * Math.PI * 2;
  let q = { x: lakeCentre.x + Math.cos(t) * 400, y: lakeCentre.y + Math.sin(t) * 400 };
  q = { x: Math.min(Math.max(q.x, 30), map.width - 30), y: Math.min(Math.max(q.y, 30), map.height - 30) };
  for (let i = 0; i < 400; i++) q = stepMovement(q, { x: lakeCentre.x - q.x, y: lakeCentre.y - q.y }, 1 / 60, map);
  assert.ok(Math.hypot(q.x - lakeCentre.x, q.y - lakeCentre.y) >= lakeCentre.r!, "walked into the largest obstacle");
}

// 2. Players can't leave the map.
let edge = { x: 60, y: 60 };
for (let i = 0; i < 300; i++) edge = stepMovement(edge, { x: -1, y: -1 }, 1 / 60, map);
assert.ok(edge.x >= PLAYER_RADIUS && edge.y >= PLAYER_RADIUS, "player left the map");

// 3. Diagonal movement isn't faster than straight movement.
const a = stepMovement({ x: 1200, y: 1300 }, { x: 1, y: 0 }, 0.05, map);
const b = stepMovement({ x: 1200, y: 1300 }, { x: 1, y: 1 }, 0.05, map);
assert.ok(Math.abs(Math.hypot(a.x - 1200, a.y - 1300) - Math.hypot(b.x - 1200, b.y - 1300)) < 0.01);

// 4. Every location and the playground center can be reached (not inside an obstacle).
for (const l of map.locations) assert.ok(!isBlocked(l, map), `location ${l.id} is blocked`);
assert.ok(!isBlocked(map.playground, map), "playground is blocked");

// 5. 1000 random spawns are all in open space.
for (let i = 0; i < 1000; i++) assert.ok(!isBlocked(randomSpawn(map), map), "spawned inside an obstacle");

// 6. Standing on a location finds it; standing at the playground finds none.
assert.equal(nearestLocation(map.locations[0], map)?.id, map.locations[0].id);
assert.equal(nearestLocation(map.playground, map), null);

console.log("movement tests passed");

// Rectangle obstacles (teachers' worlds): blocked, and a player is pushed out by the nearest side.
{
  const rectMap = { ...(map as any), obstacles: [{ x: 1000, y: 1000, w: 200, h: 100 }] } as any;
  assert.equal(isBlocked({ x: 1000, y: 1000 }, rectMap), true, "inside a rectangle is blocked");
  assert.equal(isBlocked({ x: 1000, y: 1060 }, rectMap), true, "touching the edge is blocked");
  assert.equal(isBlocked({ x: 1000, y: 1080 }, rectMap), false, "clear of the edge is open");
  const out = resolveCollisions({ x: 1090, y: 1000 }, rectMap);
  assert.ok(Math.abs(out.x - (1100 + PLAYER_RADIUS)) < 0.001 && out.y === 1000, `pushed out the near (right) side: ${JSON.stringify(out)}`);
  const corner = resolveCollisions({ x: 1110, y: 1060 }, rectMap);
  assert.ok(Math.hypot(corner.x - 1100, corner.y - 1050) >= PLAYER_RADIUS - 0.001, "pushed off the corner");
  console.log("rectangle obstacle tests passed");
}
