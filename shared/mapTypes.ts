// Shape of a theme's map data (shared/maps/*.json). Used by the page and,
// from Milestone 3, by the server to check where players are.

export type ResourceType = "food" | "water" | "shelter" | "treasure";

export interface MapLocation {
  id: string;
  type: ResourceType;
  label: string;
  x: number;
  y: number;
}

export interface Obstacle {
  x: number;
  y: number;
  r: number;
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
}
