// Movement and collision rules, kept free of Phaser so the server can run the
// same code later to check positions players send.

import type { MapData, MapLocation } from "./mapTypes.js";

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
      const dx = x - o.x;
      const dy = y - o.y;
      const minDist = o.r + PLAYER_RADIUS;
      const d = Math.hypot(dx, dy);
      if (d < minDist) {
        const nx = d === 0 ? 1 : dx / d;
        const ny = d === 0 ? 0 : dy / d;
        x = o.x + nx * minDist;
        y = o.y + ny * minDist;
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
  return map.obstacles.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r + PLAYER_RADIUS + padding);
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
