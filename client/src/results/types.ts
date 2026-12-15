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
  kind: "choice" | "math" | "text";
  text: string;
  code?: string;
  /** A built-in question's drawing (SVG text) */
  figure?: string;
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
  /** A teacher's world's own names for the location types */
  typeNames?: Record<string, string> | null;
  /** "rush" = Treasure Rush; missing = the classic rules */
  mode?: "classic" | "rush";
}

export const TYPE_ICON: Record<string, string> = { food: "🥯", water: "💧", shelter: "🏠", treasure: "🪙" };
export const TYPE_NAME: Record<string, string> = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" };
/** A world's name for a location type, falling back to the standard one */
export const nameOf = (type: string, names?: Record<string, string> | null) => names?.[type] || TYPE_NAME[type] || type;

export const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric" });
export const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const colorHex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

// ---------- A teacher's own questions and settings (Milestone 11) ----------

export interface Question {
  id: string;
  /** a location id, or "backup-living" / "backup-treasure" */
  slot: string;
  level: Level;
  kind: "choice" | "math" | "text";
  text: string;
  code?: string;
  /** Multiple choice: the first is correct */
  choices?: string[];
  answer: string;
  explanation: string;
  avoidAt?: string[];
}

export interface GameSettings {
  startingLiving: number;
  matchSeconds: number;
  points: { supply: [number, number, number]; shelter: [number, number, number]; treasure: [number, number, number] };
  suppliesPerQuestion: number;
  checkpointSeconds: number[];
  supplyPenalty: number;
  shelterCheckSeconds: number;
  shelterPenalty: number;
  warningSeconds: number;
  teleportSeconds: number;
  ceremonyGatherSeconds: number;
  ceremonyRevealSeconds: number;
}

export interface LocationInfo {
  id: string;
  label: string;
  type: string;
  /** The label is an angle (Unit Circle World): its own angle shouldn't be asked there */
  angle?: boolean;
}

export interface ContentData {
  themeId: string;
  themeName: string;
  names: Record<string, string>;
  icons: Record<string, string>;
  gatheringName: string;
  locations: LocationInfo[];
  minBackups: number;
  /** The teacher made this world: their questions are its originals (an unfinished set can be saved) */
  isOwner: boolean;
  ready: boolean;
  problems: string[];
  defaults: { settings: GameSettings; questions: Question[] };
  mine: { settings: GameSettings | null; questions: Question[] | null; updatedAt: number | null };
}

export interface QuestionCheck {
  id: string;
  errors: string[];
  warnings: string[];
}

export interface CheckResult {
  ok?: boolean;
  questions: Question[];
  checks: QuestionCheck[];
  setErrors: string[];
  /** False for a world's creator: missing questions don't stop a save (the world just isn't playable yet) */
  setErrorsBlock?: boolean;
  ready?: boolean;
  problems?: string[];
}

export const BACKUP_NAMES: Record<string, string> = {
  "backup-living": "Backups for food, water and shelter",
  "backup-treasure": "Backups for treasure",
};

/** "7:00" ↔ 420 */
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
export function parseMmss(text: string): number | null {
  const m = /^\s*(\d{1,2})\s*:\s*(\d{2})\s*$/.exec(text);
  if (!m || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
