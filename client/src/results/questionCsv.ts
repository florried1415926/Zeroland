// Questions as a spreadsheet (CSV), in the same columns as the question bank sheet:
// ID, Location, Level, Points, Answer type, Question, Correct answer, Wrong choice 1–3, Explanation, Review.
import { LEVEL_NAMES, nameOf, type GameSettings, type Level, type LocationInfo, type Question } from "./types";

/** The question bank sheet's columns, plus Code (for worlds whose questions show code). */
export const HEADERS = [
  "ID", "Location", "Level", "Points", "Answer type", "Question", "Correct answer",
  "Wrong choice 1", "Wrong choice 2", "Wrong choice 3", "Explanation (shown after a wrong answer)", "Review", "Code",
];
const KIND_NAME = { choice: "Multiple choice", math: "Exact math", text: "Short answer" } as const;

const BACKUP_LABEL: Record<string, string> = {
  "backup-living": "Backup · food, water, shelter",
  "backup-treasure": "Backup · treasure",
};

export function locationLabel(slot: string, locations: LocationInfo[], names?: Record<string, string>) {
  if (slot === "backup-living" && names && (names.food || names.water || names.shelter)) {
    return `Backup · ${nameOf("food", names).toLowerCase()}, ${nameOf("water", names).toLowerCase()}, ${nameOf("shelter", names).toLowerCase()}`;
  }
  if (slot === "backup-treasure" && names?.treasure) return `Backup · ${names.treasure.toLowerCase()}`;
  if (BACKUP_LABEL[slot]) return BACKUP_LABEL[slot];
  const l = locations.find((x) => x.id === slot);
  return l ? `${nameOf(l.type, names)} · ${l.label}` : slot;
}

/** What a correct answer earns, as in the sheet ("+4 living, +1 supply"). */
export function pointsText(q: Question, locations: LocationInfo[], s: GameSettings, names?: Record<string, string>) {
  const l = locations.find((x) => x.id === q.slot);
  if (!l) return "Same as the question it replaces";
  const i = ["fundamental", "medium", "hard"].indexOf(q.level);
  if (l.type === "treasure") return `+${s.points.treasure[i]} ${nameOf("treasure", names).toLowerCase()}`;
  if (l.type === "shelter") {
    const pts = s.points.shelter[i];
    const base = pts ? `+${pts} living` : "0";
    return i === 0 ? `${base}, gives ${nameOf("shelter", names).toLowerCase()}` : base;
  }
  const pts = s.points.supply[i];
  return `${pts ? `+${pts} living` : "0"}, +${s.suppliesPerQuestion} supply`;
}

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function questionsToCsv(questions: Question[], locations: LocationInfo[], settings: GameSettings, names?: Record<string, string>) {
  const rows = [HEADERS];
  for (const q of questions) {
    const choices = q.kind === "choice" ? (q.choices ?? []) : [];
    rows.push([
      q.id, locationLabel(q.slot, locations, names), LEVEL_NAMES[q.level], pointsText(q, locations, settings, names),
      KIND_NAME[q.kind], q.text, q.kind === "choice" ? (choices[0] ?? "") : q.answer,
      choices[1] ?? "", choices[2] ?? "", choices[3] ?? "", q.explanation, "", q.code ?? "",
    ]);
  }
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

/** RFC 4180 CSV: quoted fields, doubled quotes, line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}

export interface ImportRow {
  line: number;
  question?: Question;
  problem?: string;
}

/** Sheets sometimes keeps a leading ' on values like '1/2; drop it. */
const tidy = (v: string | undefined) => (v ?? "").trim().replace(/^'/, "").trim();

/** Reads the uploaded rows into questions (without merging). */
export function readCsvQuestions(text: string, locations: LocationInfo[]): { rows: ImportRow[]; problem?: string } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], problem: "The file has no question rows." };
  const head = table[0].map((h) => h.trim().toLowerCase());
  const col = (start: string) => head.findIndex((h) => h.startsWith(start));
  const idx = {
    id: col("id"), location: col("location"), level: col("level"), type: col("answer type"), question: col("question"),
    correct: col("correct answer"), w1: col("wrong choice 1"), w2: col("wrong choice 2"), w3: col("wrong choice 3"), explanation: col("explanation"),
  };
  const codeCol = col("code"); // optional
  const missing = Object.entries(idx).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) {
    return { rows: [], problem: `The file is missing these columns: ${missing.join(", ")}. Use the columns of the downloaded file.` };
  }
  const rows: ImportRow[] = [];
  table.slice(1).forEach((r, n) => {
    const line = n + 2;
    const get = (i: number) => tidy(r[i]);
    const id = get(idx.id);
    const locText = get(idx.location).toLowerCase();
    let slot = "";
    // "Backup · treasure" (or the world's name for treasure, a single word); otherwise the food/water/shelter pool
    if (locText.startsWith("backup")) slot = /backup\s*·\s*[^,]+$/.test(locText) ? "backup-treasure" : "backup-living";
    else {
      const label = locText.split("·").slice(1).join("·").trim();
      const squeeze = (v: string) => v.toLowerCase().replace(/\s/g, "");
      slot = locations.find((l) => squeeze(l.label) === squeeze(label))?.id ?? "";
    }
    const levelText = get(idx.level).toLowerCase();
    const level = (["fundamental", "medium", "hard"] as Level[]).find((l) => l === levelText);
    const typeText = get(idx.type).toLowerCase();
    const kind = typeText.startsWith("multiple") ? "choice" : typeText.startsWith("exact") ? "math" : typeText.startsWith("short") || typeText.startsWith("typed") ? "text" : null;
    if (!id) return rows.push({ line, problem: "No ID." });
    if (!slot) return rows.push({ line, problem: `Unknown location "${get(idx.location)}".` });
    if (!level) return rows.push({ line, problem: `Unknown level "${get(idx.level)}".` });
    if (!kind) return rows.push({ line, problem: `Unknown answer type "${get(idx.type)}" (use Multiple choice, Exact math or Short answer).` });
    const q: Question = { id, slot, level, kind, text: get(idx.question), answer: get(idx.correct), explanation: get(idx.explanation) };
    // Code keeps its line breaks and indents (no trimming inside)
    const code = codeCol >= 0 ? (r[codeCol] ?? "").replace(/^\n+|\s+$/g, "") : "";
    if (code) q.code = code;
    if (kind === "choice") q.choices = [get(idx.correct), get(idx.w1), get(idx.w2), get(idx.w3)];
    rows.push({ line, question: q });
  });
  return { rows };
}

/**
 * Merges uploaded questions into the current set: a known ID is updated; a new ID for a location replaces that
 * location's question at that level; a new backup ID is added. Questions not in the file stay as they are.
 */
export function mergeQuestions(current: Question[], uploaded: Question[]) {
  const out = current.map((q) => ({ ...q }));
  const status = new Map<string, "new" | "changed" | "same">();
  const same = (a: Question, b: Question) =>
    a.slot === b.slot && a.level === b.level && a.kind === b.kind && a.text === b.text && (a.code ?? "") === (b.code ?? "") && a.answer === b.answer &&
    a.explanation === b.explanation && JSON.stringify(a.choices ?? []) === JSON.stringify(b.choices ?? []);
  for (const q of uploaded) {
    const at = out.findIndex((x) => x.id === q.id);
    if (at >= 0) {
      status.set(q.id, same(out[at], q) ? "same" : "changed");
      out[at] = { ...q };
      continue;
    }
    if (!q.slot.startsWith("backup-")) {
      const slotAt = out.findIndex((x) => x.slot === q.slot && x.level === q.level);
      if (slotAt >= 0) {
        out[slotAt] = { ...q };
        status.set(q.id, "new");
        continue;
      }
    }
    out.push({ ...q });
    status.set(q.id, "new");
  }
  return { questions: out, status };
}
