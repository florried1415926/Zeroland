// Teachers' worlds (Milestone 12): a background picture, 12 locations, a gathering place, blocked areas, names
// and icons, and the world's original questions. Built-in worlds (Unit Circle World) come from shared/.

import { randomInt } from "node:crypto";
import { loadTheme, type Question, type Theme } from "./content.js";
import { overlaps, randomSpawn, INTERACT_RADIUS } from "../../shared/movement.js";
import { ICON_KEYS, RESOURCE_TYPES, typeName, type MapData, type MapLocation, type Obstacle, type ResourceType } from "../../shared/mapTypes.js";

export const BUILT_IN_WORLDS = ["unit-circle", "oops-loops", "right-angle"];
export const WORLD_W = 2400;
export const WORLD_H = 1800;

export interface WorldRecord {
  id: string;
  ownerUid: string;
  ownerName: string;
  visibility: "private" | "public";
  map: MapData;
  /** The world's original questions (what every teacher using it starts from) */
  questions: Question[];
  /** Bumped on every new background, so pages fetch the new picture */
  imageVersion: number;
  hasBackground: boolean;
  /** Ready to play: the map and the questions are complete */
  ready: boolean;
  /** What's still missing or wrong, in plain words */
  problems: string[];
  createdAt: number;
  updatedAt: number;
}

export interface WorldSummary {
  id: string;
  name: string;
  ownerName: string;
  visibility: "private" | "public";
  ready: boolean;
  problems: string[];
  hasBackground: boolean;
  background: string;
  updatedAt: number;
}

export const summary = (w: WorldRecord): WorldSummary => ({
  id: w.id, name: w.map.name, ownerName: w.ownerName, visibility: w.visibility, ready: w.ready, problems: w.problems,
  hasBackground: w.hasBackground, background: w.map.background, updatedAt: w.updatedAt,
});

const ID_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";
export const newWorldId = () => `w-${Array.from({ length: 10 }, () => ID_CHARS[randomInt(ID_CHARS.length)]).join("")}`;
export const isWorldId = (id: string) => /^w-[a-z0-9]{10}$/.test(id);
export const backgroundUrl = (id: string, version: number) => (version ? `/api/worlds/${id}/background?v=${version}` : "");

/** The podium stands at the top of the gathering place (same layout as Unit Circle World). */
export const podiumFor = (g: { x: number; y: number }) => ({
  first: { x: g.x, y: g.y - 64 },
  second: { x: g.x - 60, y: g.y - 34 },
  third: { x: g.x + 60, y: g.y - 19 },
});

/** A new world: the gathering place in the middle, the 12 locations around it, ready to be dragged into place. */
export function newWorldMap(id: string, name: string): MapData {
  const playground = { x: WORLD_W / 2, y: WORLD_H / 2, r: 180, name: "Central Gathering" };
  const order: ResourceType[] = ["food", "water", "treasure", "shelter"];
  const locations: MapLocation[] = Array.from({ length: 12 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
    return {
      id: `loc-${i + 1}`,
      type: order[i % 4],
      label: `Spot ${i + 1}`,
      x: Math.round(playground.x + Math.cos(a) * 640),
      y: Math.round(playground.y + Math.sin(a) * 560),
    };
  });
  return {
    id, name, width: WORLD_W, height: WORLD_H, background: "", playground, podium: podiumFor(playground), spawn: { margin: 80 },
    locations, obstacles: [], names: {}, icons: {}, drawGathering: true,
  };
}

const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
};
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Takes what the teacher's page sent and keeps only valid, in-range values (the id, size and background stay the server's). */
export function cleanMap(input: unknown, current: MapData): MapData {
  const m = (input ?? {}) as Partial<MapData>;
  const g = m.playground ?? current.playground;
  const playground = {
    x: num(g.x, 0, WORLD_W, current.playground.x),
    y: num(g.y, 0, WORLD_H, current.playground.y),
    r: num(g.r, 60, 400, current.playground.r),
    name: text(g.name, 30) || current.playground.name,
  };
  const types = new Set<string>(RESOURCE_TYPES);
  const locations = (Array.isArray(m.locations) ? m.locations : current.locations).slice(0, 20).map((l, i) => ({
    id: /^loc-[a-z0-9-]{1,20}$/.test(String(l?.id)) ? String(l.id) : `loc-${i + 1}`,
    type: (types.has(String(l?.type)) ? l.type : "food") as ResourceType,
    label: text(l?.label, 24),
    x: num(l?.x, 0, WORLD_W, WORLD_W / 2),
    y: num(l?.y, 0, WORLD_H, WORLD_H / 2),
  }));
  // Unique location ids
  const seen = new Set<string>();
  locations.forEach((l, i) => {
    if (seen.has(l.id)) l.id = `loc-x${i + 1}`;
    seen.add(l.id);
  });
  const obstacles: Obstacle[] = (Array.isArray(m.obstacles) ? m.obstacles : current.obstacles).slice(0, 150).map((o) => {
    const x = num(o?.x, 0, WORLD_W, 0);
    const y = num(o?.y, 0, WORLD_H, 0);
    if (o?.w !== undefined || o?.h !== undefined) return { x, y, w: num(o.w, 10, WORLD_W, 100), h: num(o.h, 10, WORLD_H, 100) };
    return { x, y, r: num(o?.r, 10, 600, 50) };
  });
  const names: Partial<Record<ResourceType, string>> = {};
  const icons: Partial<Record<ResourceType, string>> = {};
  for (const t of RESOURCE_TYPES) {
    const n = text(m.names?.[t] ?? current.names?.[t], 20);
    if (n) names[t] = n;
    const icon = String(m.icons?.[t] ?? current.icons?.[t] ?? "");
    if (ICON_KEYS.includes(icon)) icons[t] = icon;
  }
  return {
    ...current,
    name: text(m.name, 40) || current.name,
    description: m.description === undefined ? current.description : text(m.description, 120) || undefined,
    playground,
    podium: podiumFor(playground),
    locations,
    obstacles,
    names,
    icons,
    drawGathering: true,
  };
}

/** What stops a map from being played, in plain words (empty = fine). */
export function mapProblems(map: MapData): string[] {
  const out: string[] = [];
  if (!map.name.trim()) out.push("Give the world a name.");
  if (map.locations.length !== 12) out.push(`A world needs exactly 12 locations (it has ${map.locations.length}).`);
  for (const t of RESOURCE_TYPES) {
    const n = map.locations.filter((l) => l.type === t).length;
    if (n !== 3) out.push(`It needs 3 ${typeName(map, t)} locations (it has ${n}).`);
  }
  const labels = new Map<string, number>();
  for (const l of map.locations) {
    const name = l.label || l.id;
    if (!l.label.trim()) out.push(`Give every location a label (${l.id} has none).`);
    labels.set(l.label.toLowerCase(), (labels.get(l.label.toLowerCase()) ?? 0) + 1);
    if (l.x < 70 || l.y < 70 || l.x > map.width - 70 || l.y > map.height - 70) out.push(`${name} is too close to the edge of the map.`);
    if (map.obstacles.some((o) => overlaps(l, o, 40))) out.push(`${name} is inside or touching a blocked area.`);
    const g = map.playground;
    if (Math.hypot(l.x - g.x, l.y - g.y) < g.r + 120) out.push(`${name} is too close to the ${g.name}.`);
  }
  for (const [label, n] of labels) if (label && n > 1) out.push(`Two locations share the label "${label}".`);
  const minGap = INTERACT_RADIUS * 2;
  for (let i = 0; i < map.locations.length; i++) {
    for (let j = i + 1; j < map.locations.length; j++) {
      const a = map.locations[i];
      const b = map.locations[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < minGap) out.push(`${a.label || a.id} and ${b.label || b.id} are too close together.`);
    }
  }
  const g = map.playground;
  if (g.x - g.r < 150 || g.y - g.r < 150 || g.x + g.r > map.width - 150 || g.y + g.r > map.height - 150) {
    out.push(`The ${g.name} needs more room around it: move it away from the edge.`);
  }
  if (map.obstacles.some((o) => overlaps(g, o, g.r + 100))) out.push(`Keep blocked areas out of the ${g.name} and the space around it.`);
  // Somewhere to start: random starting spots must be findable.
  let open = 0;
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const p = randomSpawn(map, rng);
    if (!(p.x === g.x && p.y === g.y + g.r + 60)) open++;
  }
  if (open < 30) out.push("There isn't enough open space for players to start: remove some blocked areas.");
  return [...new Set(out)];
}

/** Any world by id, as the game uses it: built-in from shared/, a teacher's from the store. */
export async function getTheme(id: string, load: (id: string) => Promise<WorldRecord | null>): Promise<{ theme: Theme; world: WorldRecord | null } | null> {
  if (BUILT_IN_WORLDS.includes(id)) return { theme: loadTheme(id), world: null };
  if (!isWorldId(id)) return null;
  const world = await load(id);
  if (!world) return null;
  return { theme: { map: world.map, questions: world.questions }, world };
}
