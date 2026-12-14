// Loads a theme's map and questions from the shared/ folder.
// (From Milestone 9 the teacher's themes and questions will come from Firestore instead.)

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { MapData } from "../../shared/mapTypes.js";

export type Level = "fundamental" | "medium" | "hard";
export const LEVELS: Level[] = ["fundamental", "medium", "hard"];

export interface Question {
  id: string;
  slot: string; // a location id, or "backup-living" / "backup-treasure"
  level: Level;
  /** choice = multiple choice; math = exact math (π, √, °); text = a typed short answer (spaces and capitals ignored) */
  kind: "choice" | "math" | "text";
  text: string;
  /** Code shown under the question in a monospace box (line breaks and indents kept), e.g. a Java loop */
  code?: string;
  /** Built-in questions only: a small drawing (SVG text) shown with the question, e.g. a right triangle */
  figure?: string;
  choices?: string[]; // the first is correct
  answer: string;
  explanation: string;
  avoidAt?: string[]; // location ids where this question must not be asked
}

export interface Theme {
  map: MapData;
  questions: Question[];
}

/** The repository root: the first folder above this file that holds shared/maps. */
function findRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "shared", "maps"))) return dir;
    dir = path.dirname(dir);
  }
  throw new Error("Can't find the shared/ folder");
}

export const ROOT = findRoot();

const cache = new Map<string, Theme>();

/** A built-in question's drawing, looked up when results are read (it is not saved with every answer). */
export function figureFor(themeId: string, questionId: string): string | undefined {
  if (!/^[a-z0-9-]+$/.test(themeId) || themeId.startsWith("w-")) return undefined;
  try {
    return loadTheme(themeId).questions.find((q) => q.id === questionId)?.figure;
  } catch {
    return undefined;
  }
}
/** Adds the drawings back to saved answers, for the review and teacher pages. */
export const withFigures = <P extends { attempts: { questionId: string }[] }>(themeId: string, p: P): P => ({
  ...p,
  attempts: p.attempts.map((a) => {
    const figure = figureFor(themeId, a.questionId);
    return figure ? { ...a, figure } : a;
  }),
});

export function loadTheme(themeId: string): Theme {
  if (!/^[a-z0-9-]+$/.test(themeId)) throw new Error(`Bad theme id: ${themeId}`);
  let theme = cache.get(themeId);
  if (!theme) {
    const map = JSON.parse(readFileSync(path.join(ROOT, "shared/maps", `${themeId}.json`), "utf8")) as MapData;
    const bank = JSON.parse(readFileSync(path.join(ROOT, "shared/questions", `${themeId}.json`), "utf8"));
    theme = { map, questions: bank.questions as Question[] };
    cache.set(themeId, theme);
  }
  return theme;
}
