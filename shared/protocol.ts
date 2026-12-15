// Messages between the page and the game server during a match.

import type { ResourceType } from "./mapTypes.js";

export type LevelName = "fundamental" | "medium" | "hard";

/** page → server */
export interface MoveMsg { x: number; y: number }
export interface OpenMsg { locationId: string }
/** Multiple choice: the index of the chosen option as it was shown. Exact math or short answer: the typed text. */
export interface AnswerMsg { choice?: number; text?: string }

/** server → page: a question to show. The correct answer is never sent before the student answers. */
export interface QuestionMsg {
  locationId: string;
  locationLabel: string;
  type: ResourceType;
  level: LevelName;
  kind: "choice" | "math" | "text";
  text: string;
  /** Code shown under the question (line breaks and indents kept) */
  code?: string;
  /** A drawing for the question (built-in questions only), as SVG text */
  figure?: string;
  choices?: string[];
  reward: string; // e.g. "+4 living, +1 supply"
  isRetry: boolean; // true when this is a backup after a wrong answer
  /** Treasure Rush: how long this player may hold the resource before it drops back for others */
  holdSeconds?: number;
}

/** server → page: what came of an answer. */
export interface ResultMsg {
  correct: boolean;
  reward?: string; // what was earned, when correct
  correctAnswer?: string; // when wrong
  explanation?: string; // when wrong
  locationDone: boolean; // all three questions at this location are answered
  nextLevel?: LevelName; // the next question waiting at this location
  /** Treasure Rush: what happened to the resource, e.g. "It's back on the ground for the others." */
  note?: string;
}

/** server → everyone (Treasure Rush): the second wave of resources has dropped. */
export interface WaveMsg { count: number }

/** server → page: an answer that couldn't be read (stays open, doesn't count). */
export interface InvalidMsg { message: string }

/** server → page: a location couldn't be opened. */
export interface DeniedMsg { message: string }

/** server → page: the server moved the player (an impossible move was corrected). */
export interface PositionMsg { x: number; y: number }

/** server → page: what a checkpoint did to this player. */
export interface CheckpointMsg {
  /** The countdown clock when it happened, e.g. "5:00". */
  clock: string;
  /** A supply was used up (no points lost for supplies). */
  usedSupply: boolean;
  /** Living points lost for having no supply (0 if a supply was used). */
  supplyLoss: number;
  /** Living points lost for never having found shelter (0 if not a shelter check, or sheltered). */
  shelterLoss: number;
  /** True if this was the shelter check and the player had shelter. */
  shelterOk: boolean;
  living: number;
  /** Treasure is locked because living points reached 0. */
  treasureLocked: boolean;
}

/** server → page: the open question was cancelled because time ran out (no points). */
export interface CancelledMsg { message: string }
