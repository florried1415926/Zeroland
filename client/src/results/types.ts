// Shapes returned by the results API (server/src/results.ts and api.ts).

export type Level = "fundamental" | "medium" | "hard";
export const LEVEL_NAMES: Record<Level, string> = { fundamental: "Fundamental", medium: "Medium", hard: "Hard" };
export const LEVELS: Level[] = ["fundamental", "medium", "hard"];

export interface Attempt {
  n: number;
  questionId: string;
  locationLabel: string;
  locationType: string;
  level: Level;
  kind: "choice" | "math";
  text: string;
  choices?: string[];
  given?: string;
  /** null = not finished (still open when time ran out) */
  correct: boolean | null;
  reward: string;
  correctAnswer?: string;
  explanation?: string;
  atSeconds: number;
}

export interface PlayerResult {
  name: string;
  color: number;
  rank: number;
  step: number;
  living: number;
  treasure: number;
  total: number;
  hungry: number;
  levels: Record<Level, { attempted: number; correct: number }>;
  attempts: Attempt[];
}

export interface MatchSummary {
  id: string;
  code: string;
  themeId: string;
  themeName: string;
  startedAt: number;
  endedAt: number;
  expiresAt: number;
  playerCount: number;
  top: { name: string; rank: number; total: number }[];
  classCode?: string;
  className?: string;
}

export const TYPE_ICON: Record<string, string> = { food: "🥯", water: "💧", shelter: "🏠", treasure: "🪙" };
export const TYPE_NAME: Record<string, string> = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" };

export const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric" });
export const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const colorHex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
