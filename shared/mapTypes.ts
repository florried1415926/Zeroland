// Shape of a theme's map data (shared/maps/*.json). Used by the page and,
// from Milestone 3, by the server to check where players are.

export type ResourceType = "food" | "water" | "shelter" | "treasure";

export interface MapLocation {
  id: string;
  type: ResourceType;
  label: string;
  x: number;
  y: number;
  /** Built-in worlds: the direction of the location's label in degrees (0 = right, 90 = down); default: away from the gathering place */
  labelAngle?: number;
}

/** A blocked area: a circle (r) or a rectangle (w × h), both centred on x, y. */
export interface Obstacle {
  x: number;
  y: number;
  r?: number;
  w?: number;
  h?: number;
}

export interface MapData {
  id: string;
  name: string;
  width: number;
  height: number;
  background: string;
  playground: { x: number; y: number; r: number; name: string };
  /** Where a character stands on each podium step during the ceremony. */
  podium: { first: { x: number; y: number }; second: { x: number; y: number }; third: { x: number; y: number } };
  spawn: { margin: number };
  locations: MapLocation[];
  obstacles: Obstacle[];
  /** Teachers' worlds: their own names for the four location types (e.g. "Gold" for treasure). */
  names?: Partial<Record<ResourceType, string>>;
  /** Teachers' worlds: an icon from ICON_KEYS for each location type. */
  icons?: Partial<Record<ResourceType, string>>;
  /** One line about the world, shown on the start screen (teachers' worlds: optional). */
  description?: string;
  /** Built-in worlds: how the start screen frames the picture, as CSS background size and position (default: cover, centred). */
  startView?: { size: string; position: string };
  /** The world's colour for the start screen's Create button (built-in worlds). */
  accent?: string;
  /** Teachers' worlds: the game draws the gathering place and podium (built-in pictures already have them). */
  drawGathering?: boolean;
  /** Teachers' worlds: who made it and whether other teachers can use it. */
  ownerUid?: string;
}

export const RESOURCE_TYPES: ResourceType[] = ["food", "water", "shelter", "treasure"];
export const DEFAULT_TYPE_NAMES: Record<ResourceType, string> = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" };
/** Built-in location icons (client/public/icons/<key>.svg) */
export const ICON_KEYS = [
  "food", "apple", "pizza", "coffee", "water", "cup", "bottle", "battery", "soup", "keyboard", "donut", "pinkdrink", "castle", "trigem",
  "shelter", "house", "server", "umbrella", "treasure", "gold", "gem", "trophy",
];
/** The name a world uses for a location type ("Gold"), and the same in a sentence ("gold"). */
export const typeName = (map: Pick<MapData, "names"> | null | undefined, t: ResourceType) => map?.names?.[t]?.trim() || DEFAULT_TYPE_NAMES[t];
export const typeWord = (map: Pick<MapData, "names"> | null | undefined, t: ResourceType) => typeName(map, t).toLowerCase();
export const typeIcon = (map: Pick<MapData, "icons"> | null | undefined, t: ResourceType) => {
  const key = map?.icons?.[t];
  return key && ICON_KEYS.includes(key) ? key : t;
};
