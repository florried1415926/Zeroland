// Each teacher's own copy of the questions and game settings (Milestone 11).
// A room created with a teacher's class code uses that teacher's copy; any other room uses the originals.
// Everything a teacher saves is checked here first.

import { checkMathAnswer, evaluateExact, normalizeAnswer } from "./answers.js";
import { LEVELS, type Level, type Question, type Theme } from "./content.js";
import { DEFAULT_SETTINGS, type GameSettings } from "./settings.js";
import { typeName, typeWord, type MapLocation } from "../../shared/mapTypes.js";

export interface TeacherContent {
  /** A full set of settings, or none = the originals */
  settings?: GameSettings;
  /**
   * The teacher's changes to the world's original questions: edited or added questions, and removed ids.
   * Questions the teacher didn't touch follow the originals, so a world creator's later fixes reach them.
   */
  questionOverrides?: Question[];
  removedIds?: string[];
  /** Before Milestone 12: a full copy of the questions (read as changes against the originals) */
  questions?: Question[];
  updatedAt: number;
}

const sameQuestion = (a: Question, b: Question) =>
  a.slot === b.slot && a.level === b.level && a.kind === b.kind && a.text === b.text && (a.code ?? "") === (b.code ?? "") &&
  a.answer === b.answer && a.explanation === b.explanation && JSON.stringify(a.choices ?? []) === JSON.stringify(b.choices ?? []);

/** A teacher's whole list, stored as changes against the originals. */
export function toOverrides(originals: Question[], list: Question[]) {
  const byId = new Map(originals.map((q) => [q.id, q]));
  const ids = new Set(list.map((q) => q.id));
  return {
    questionOverrides: list.filter((q) => !byId.has(q.id) || !sameQuestion(q, byId.get(q.id)!)),
    removedIds: originals.filter((q) => !ids.has(q.id)).map((q) => q.id),
  };
}

/** The questions a teacher's classes get: the originals with the teacher's changes (null = no changes). */
export function effectiveQuestions(originals: Question[], c: TeacherContent | null): Question[] | null {
  if (!c) return null;
  let overrides = c.questionOverrides;
  let removed = c.removedIds;
  if (!overrides && c.questions?.length) ({ questionOverrides: overrides, removedIds: removed } = toOverrides(originals, c.questions));
  if (!overrides?.length && !removed?.length) return null;
  const changed = new Map((overrides ?? []).map((q) => [q.id, q]));
  const gone = new Set(removed ?? []);
  const out = originals
    .filter((q) => !gone.has(q.id))
    .map((q) => {
      const c = changed.get(q.id);
      if (!c) return q;
      return q.figure ? { ...c, figure: q.figure } : c; // a built-in question's drawing stays when a teacher edits its words
    });
  const have = new Set(out.map((q) => q.id));
  for (const q of overrides ?? []) if (!have.has(q.id)) out.push(q);
  return out;
}

export const BACKUP_SLOTS = ["backup-living", "backup-treasure"] as const;
/** Each backup pool keeps at least this many questions per level, so a retry is usually a fresh question. */
export const MIN_BACKUPS = 2;

// ---------- Settings ----------

const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);
const clock = (matchSeconds: number, played: number) => {
  const left = matchSeconds - played;
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
};

/**
 * Checks a teacher's settings. Times are seconds played (the page shows them as countdown clock times).
 * Returns the cleaned settings, or the problems in plain words.
 */
export function checkSettings(input: unknown): { settings?: GameSettings; errors: string[] } {
  const s = (input ?? {}) as Partial<GameSettings>;
  const errors: string[] = [];
  const num = (v: unknown, label: string, min: number, max: number) => {
    const n = int(v);
    if (!(n >= min && n <= max)) errors.push(`${label} must be a whole number from ${min} to ${max}.`);
    return n;
  };
  const triple = (v: unknown, label: string): [number, number, number] => {
    const a = Array.isArray(v) ? v : [];
    return [0, 1, 2].map((i) => num(a[i], `${label} (${LEVELS[i]})`, 0, 50)) as [number, number, number];
  };

  const matchSeconds = num(s.matchSeconds, "Match length", 3 * 60, 20 * 60);
  const out: GameSettings = {
    startingLiving: num(s.startingLiving, "Starting living points", 1, 100),
    matchSeconds,
    points: {
      supply: triple(s.points?.supply, "Food and water points"),
      shelter: triple(s.points?.shelter, "Shelter points"),
      treasure: triple(s.points?.treasure, "Treasure points"),
    },
    suppliesPerQuestion: num(s.suppliesPerQuestion, "Supplies per correct food or water answer", 0, 10),
    checkpointSeconds: (Array.isArray(s.checkpointSeconds) ? s.checkpointSeconds : []).map((v) => int(v)),
    supplyPenalty: num(s.supplyPenalty, "Supply penalty", 0, 50),
    shelterCheckSeconds: int(s.shelterCheckSeconds),
    shelterPenalty: num(s.shelterPenalty, "Shelter penalty", 0, 50),
    warningSeconds: int(s.warningSeconds),
    teleportSeconds: int(s.teleportSeconds),
    ceremonyGatherSeconds: DEFAULT_SETTINGS.ceremonyGatherSeconds,
    ceremonyRevealSeconds: DEFAULT_SETTINGS.ceremonyRevealSeconds,
  };
  if (!Number.isNaN(matchSeconds) && errors.length === 0) {
    const inMatch = (played: number, label: string) => {
      if (!(played > 0 && played < matchSeconds)) errors.push(`${label} must be a clock time during the match.`);
    };
    if (out.checkpointSeconds.length !== 3) errors.push("There must be exactly 3 checkpoints.");
    out.checkpointSeconds.forEach((c, i) => inMatch(c, `Checkpoint ${i + 1}`));
    inMatch(out.shelterCheckSeconds, "The shelter check");
    inMatch(out.warningSeconds, "The warning");
    inMatch(out.teleportSeconds, "The teleport");
    if (errors.length === 0) {
      const [a, b, c] = out.checkpointSeconds;
      if (!(a < b && b < c)) errors.push("The checkpoints must come in order: checkpoint 1 first (the highest clock time), then 2, then 3.");
      const t = out.teleportSeconds;
      if (out.warningSeconds > t) errors.push(`The warning (${clock(matchSeconds, out.warningSeconds)}) must come before the teleport (${clock(matchSeconds, t)}).`);
      out.checkpointSeconds.forEach((cp, i) => {
        if (cp >= t) errors.push(`Checkpoint ${i + 1} (${clock(matchSeconds, cp)}) must come before the teleport (${clock(matchSeconds, t)}).`);
      });
      if (out.shelterCheckSeconds >= t) {
        errors.push(`The shelter check (${clock(matchSeconds, out.shelterCheckSeconds)}) must come before the teleport (${clock(matchSeconds, t)}).`);
      }
    }
  }
  return errors.length ? { errors } : { settings: out, errors };
}

// ---------- Questions ----------

/** All angles written in a text (5π/6, −7π/4, π, 315°, −45°), in degrees from 0 to 359. */
export function anglesIn(text: string): number[] {
  const out: number[] = [];
  const t = text.replace(/[−–]/g, "-");
  // Radians: [-][n]π[/d], not part of a longer number
  for (const m of t.matchAll(/(?<![\d.])(-?)(\d*)π(?:\/(\d+))?/g)) {
    const sign = m[1] ? -1 : 1;
    const n = m[2] ? Number(m[2]) : 1;
    const d = m[3] ? Number(m[3]) : 1;
    out.push((((sign * n * 180) / d) % 360 + 360) % 360);
  }
  for (const m of t.matchAll(/(?<![\d.])(-?)(\d+)°/g)) {
    out.push((((m[1] ? -1 : 1) * Number(m[2])) % 360 + 360) % 360);
  }
  return out.map((a) => Math.round(a * 1000) / 1000);
}

/** The location's angle in degrees, from its label (e.g. "7π/4" → 315). */
export const locationDegrees = (loc: MapLocation) => anglesIn(loc.label)[0];

/** Locations whose own angle (or one landing in the same spot) appears in the question. */
export function locationsMentioned(text: string, locations: MapLocation[]): string[] {
  const angles = new Set(anglesIn(text));
  return locations.filter((l) => angles.has(locationDegrees(l))).map((l) => l.id);
}

export interface QuestionCheck {
  id: string;
  errors: string[];
  warnings: string[];
}

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Code keeps its line breaks and indents: tabs become 4 spaces, trailing spaces and blank first/last lines go. */
export function cleanCode(v: unknown): string {
  return String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .join("\n")
    .replace(/^\n+|\n+$/g, "")
    .slice(0, 1500);
}

/**
 * Checks a whole question set for a theme: every location keeps one question per level, each backup pool keeps
 * at least MIN_BACKUPS per level, answers are readable, choices are complete. Returns the cleaned set (backups
 * get their "don't ask here" locations worked out) and a check per question.
 */
export function checkQuestions(input: unknown, theme: Theme): { questions: Question[]; checks: QuestionCheck[]; setErrors: string[] } {
  const locations = theme.map.locations;
  const slots = new Set([...locations.map((l) => l.id), ...BACKUP_SLOTS]);
  const list = Array.isArray(input) ? input : [];
  const checks: QuestionCheck[] = [];
  const questions: Question[] = [];
  const seen = new Set<string>();
  const setErrors: string[] = [];
  if (list.length > 300) setErrors.push("That's too many questions (at most 300).");

  for (const raw of list.slice(0, 300)) {
    const r = (raw ?? {}) as Partial<Question>;
    const errors: string[] = [];
    const warnings: string[] = [];
    const id = clean(r.id, 20);
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(id)) errors.push("The ID can only use letters, digits, - and _.");
    if (seen.has(id)) errors.push(`The ID ${id} is used twice.`);
    seen.add(id);
    const slot = String(r.slot ?? "");
    if (!slots.has(slot)) errors.push("Unknown location.");
    const level = r.level as Level;
    if (!LEVELS.includes(level)) errors.push("The level must be fundamental, medium or hard.");
    const kind = r.kind === "math" || r.kind === "choice" || r.kind === "text" ? r.kind : null;
    if (!kind) errors.push("The answer type must be multiple choice, exact math or a typed short answer.");
    const text = clean(r.text, 300);
    if (!text) errors.push("The question is empty.");
    const explanation = clean(r.explanation, 600);
    if (!explanation) errors.push("Add an explanation (students see it after a wrong answer).");

    let choices: string[] | undefined;
    let answer = clean(r.answer, 60);
    if (kind === "choice") {
      choices = (Array.isArray(r.choices) ? r.choices : []).map((c) => clean(c, 60));
      if (choices.length !== 4 || choices.some((c) => !c)) errors.push("Multiple choice needs the correct answer and 3 wrong choices.");
      else if (new Set(choices.map((c) => normalizeAnswer(c))).size !== 4) errors.push("The 4 choices must all be different.");
      answer = choices[0] ?? "";
    } else if (kind === "text") {
      if (!answer) errors.push("Type the answer students must type.");
    } else if (kind === "math") {
      if (!answer) errors.push("Type the exact answer.");
      else {
        const body = normalizeAnswer(answer).replace(/°$/, "");
        const v = evaluateExact(body);
        if (typeof v === "string") errors.push(`The game can't read the answer "${answer}": ${v}`);
        else if (!Number.isFinite(v)) errors.push(`The answer "${answer}" isn't a number the game can check.`);
        else if (checkMathAnswer(answer, answer).ok !== true) errors.push(`The game can't read the answer "${answer}".`);
      }
    }

    // A location's own angle should never be the question (warn: the teacher decides).
    const loc = locations.find((l) => l.id === slot);
    // The question and its correct answer both count: neither should be the location's angle.
    const mentioned = text ? locationsMentioned(`${text} ${r.code ?? ""} ${answer}`, locations) : [];
    if (loc && mentioned.includes(loc.id)) {
      warnings.push(`The question or its answer uses ${loc.label} (or an angle in the same spot), which is this location's own angle.`);
    }
    const code = cleanCode(r.code);
    if (code.split("\n").length > 30) errors.push("Keep the code to 30 lines or fewer.");
    const q: Question = { id, slot, level, kind: kind ?? "choice", text, answer, explanation };
    if (code) q.code = code;
    if (choices) q.choices = choices;
    // Backups are never asked at a location whose angle they mention.
    if (slot.startsWith("backup-") && mentioned.length) q.avoidAt = mentioned;
    questions.push(q);
    checks.push({ id, errors, warnings });
  }

  // The structure: one question per location and level; enough backups.
  for (const l of locations) {
    for (const lv of LEVELS) {
      const n = questions.filter((q) => q.slot === l.id && q.level === lv).length;
      if (n !== 1) setErrors.push(`${l.label} (${typeName(theme.map, l.type)}) needs exactly one ${lv} question (it has ${n}).`);
    }
  }
  for (const pool of BACKUP_SLOTS) {
    for (const lv of LEVELS) {
      const n = questions.filter((q) => q.slot === pool && q.level === lv).length;
      if (n < MIN_BACKUPS) {
        const m = theme.map;
        const what = pool === "backup-treasure" ? typeWord(m, "treasure") : `${typeWord(m, "food")}, ${typeWord(m, "water")} and ${typeWord(m, "shelter")}`;
        setErrors.push(`Keep at least ${MIN_BACKUPS} ${lv} backup questions for ${what} (there are ${n}).`);
      }
    }
  }
  return { questions, checks, setErrors };
}
