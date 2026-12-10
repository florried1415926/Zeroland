// Messages between the page and the game server during a match.

import type { ResourceType } from "./mapTypes.js";

export type LevelName = "fundamental" | "medium" | "hard";

/** page → server */
export interface MoveMsg { x: number; y: number }
export interface OpenMsg { locationId: string }
/** Multiple choice: the index of the chosen option as it was shown. Exact math: the typed text. */
export interface AnswerMsg { choice?: number; text?: string }

/** server → page: a question to show. The correct answer is never sent before the student answers. */
export interface QuestionMsg {
  locationId: string;
  locationLabel: string;
  type: ResourceType;
  level: LevelName;
  kind: "choice" | "math";
  text: string;
  choices?: string[];
  reward: string; // e.g. "+4 living, +1 supply"
  isRetry: boolean; // true when this is a backup after a wrong answer
}

/** server → page: what came of an answer. */
export interface ResultMsg {
  correct: boolean;
  reward?: string; // what was earned, when correct
  correctAnswer?: string; // when wrong
  explanation?: string; // when wrong
  locationDone: boolean; // all three questions at this location are answered
  nextLevel?: LevelName; // the next question waiting at this location
}

/** server → page: an answer that couldn't be read (stays open, doesn't count). */
export interface InvalidMsg { message: string }

/** server → page: a location couldn't be opened. */
export interface DeniedMsg { message: string }

/** server → page: the server moved the player (an impossible move was corrected). */
export interface PositionMsg { x: number; y: number }
