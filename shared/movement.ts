// Movement and collision rules, kept free of Phaser so the server can run the
// same code later to check positions players send.

import type { MapData, MapLocation, Obstacle } from "./mapTypes.js";

export const PLAYER_RADIUS = 22;
export const PLAYER_SPEED = 280; // map pixels per second
export const INTERACT_RADIUS = 90; // how close a player must be to use a location

export interface Point {
  x: number;
  y: number;
}

/** Moves a player one step in direction `dir` (any length; normalized here), sliding around obstacles. */
export function stepMovement(pos: Point, dir: Point, dtSeconds: number, map: MapData): Point {
  const len = Math.hypot(dir.x, dir.y);
  if (len === 0 || dtSeconds <= 0) return { ...pos };
  // Cap the step so a slow frame can't jump through an obstacle.
  const dist = Math.min(PLAYER_SPEED * dtSeconds, PLAYER_RADIUS);
  const next = { x: pos.x + (dir.x / len) * dist, y: pos.y + (dir.y / len) * dist };
  return resolveCollisions(next, map);
}

/** Pushes a point out of obstacles and keeps it inside the map. */
export function resolveCollisions(p: Point, map: MapData): Point {
  let { x, y } = p;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const o of map.obstacles) {
      const out = pushOut({ x, y }, o, PLAYER_RADIUS);
      if (out) {
        x = out.x;
        y = out.y;
        moved = true;
      }
    }
    x = Math.min(Math.max(x, PLAYER_RADIUS), map.width - PLAYER_RADIUS);
    y = Math.min(Math.max(y, PLAYER_RADIUS), map.height - PLAYER_RADIUS);
    if (!moved) break;
  }
  return { x, y };
}

/** True if a player standing at `p` would overlap an obstacle or leave the map. */
export function isBlocked(p: Point, map: MapData, padding = 0): boolean {
  if (p.x < PLAYER_RADIUS || p.y < PLAYER_RADIUS || p.x > map.width - PLAYER_RADIUS || p.y > map.height - PLAYER_RADIUS) {
    return true;
  }
  return map.obstacles.some((o) => overlaps(p, o, PLAYER_RADIUS + padding));
}

/** True if a circle of radius `radius` at `p` overlaps the obstacle. */
export function overlaps(p: Point, o: Obstacle, radius: number): boolean {
  if (o.w !== undefined && o.h !== undefined) {
    const cx = Math.min(Math.max(p.x, o.x - o.w / 2), o.x + o.w / 2);
    const cy = Math.min(Math.max(p.y, o.y - o.h / 2), o.y + o.h / 2);
    return Math.hypot(p.x - cx, p.y - cy) < radius;
  }
  return Math.hypot(p.x - o.x, p.y - o.y) < (o.r ?? 0) + radius;
}

/** Where a circle of radius `radius` at `p` must move to stop overlapping the obstacle (null = it doesn't overlap). */
function pushOut(p: Point, o: Obstacle, radius: number): Point | null {
  if (o.w !== undefined && o.h !== undefined) {
    const hw = o.w / 2;
    const hh = o.h / 2;
    const inside = Math.abs(p.x - o.x) <= hw && Math.abs(p.y - o.y) <= hh;
    if (inside) {
      // Centre inside the rectangle: leave by the nearest side.
      const exits = [
        { x: o.x - hw - radius, y: p.y, d: p.x - (o.x - hw) },
        { x: o.x + hw + radius, y: p.y, d: o.x + hw - p.x },
        { x: p.x, y: o.y - hh - radius, d: p.y - (o.y - hh) },
        { x: p.x, y: o.y + hh + radius, d: o.y + hh - p.y },
      ].sort((a, b) => a.d - b.d);
      return { x: exits[0].x, y: exits[0].y };
    }
    const cx = Math.min(Math.max(p.x, o.x - hw), o.x + hw);
    const cy = Math.min(Math.max(p.y, o.y - hh), o.y + hh);
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d >= radius) return null;
    return { x: cx + ((p.x - cx) / d) * radius, y: cy + ((p.y - cy) / d) * radius };
  }
  const dx = p.x - o.x;
  const dy = p.y - o.y;
  const minDist = (o.r ?? 0) + radius;
  const d = Math.hypot(dx, dy);
  if (d >= minDist) return null;
  const nx = d === 0 ? 1 : dx / d;
  const ny = d === 0 ? 0 : dy / d;
  return { x: o.x + nx * minDist, y: o.y + ny * minDist };
}

/** A random open spot for the start of a match: away from obstacles, locations and the playground. */
export function randomSpawn(map: MapData, rng: () => number = Math.random): Point {
  const m = map.spawn.margin;
  for (let i = 0; i < 500; i++) {
    const p = { x: m + rng() * (map.width - 2 * m), y: m + rng() * (map.height - 2 * m) };
    if (isBlocked(p, map, 20)) continue;
    if (map.locations.some((l) => Math.hypot(p.x - l.x, p.y - l.y) < INTERACT_RADIUS + 40)) continue;
    if (Math.hypot(p.x - map.playground.x, p.y - map.playground.y) < map.playground.r + 60) continue;
    return p;
  }
  return { x: map.playground.x, y: map.playground.y + map.playground.r + 60 };
}

/** The location the player is close enough to use, if any (nearest wins). */
export function nearestLocation(p: Point, map: MapData): MapLocation | null {
  let best: MapLocation | null = null;
  let bestD = INTERACT_RADIUS;
  for (const l of map.locations) {
    const d = Math.hypot(p.x - l.x, p.y - l.y);
    if (d <= bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
}

/** Spots a player can walk to from the gathering place, on a grid of `step` pixels (for scattering things fairly). */
export function reachableFrom(map: MapData, step = 20): (p: Point) => boolean {
  const cols = Math.ceil(map.width / step);
  const rows = Math.ceil(map.height / step);
  const seen = new Uint8Array(cols * rows);
  const start = [Math.round(map.playground.x / step), Math.round(map.playground.y / step)];
  const queue = [start];
  seen[start[1] * cols + start[0]] = 1;
  while (queue.length) {
    const [cx, cy] = queue.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[ny * cols + nx]) continue;
      if (isBlocked({ x: nx * step, y: ny * step }, map)) continue;
      seen[ny * cols + nx] = 1;
      queue.push([nx, ny]);
    }
  }
  return (p) => {
    const x = Math.round(p.x / step);
    const y = Math.round(p.y / step);
    return x >= 0 && y >= 0 && x < cols && y < rows && seen[y * cols + x] === 1;
  };
}
