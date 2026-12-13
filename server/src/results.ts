// Saved data: teachers, their class codes, match results (one record per match for the teacher, and one per
// student for their own review). Stored in Firestore when the server has a Firebase key; otherwise kept in
// memory (local testing), which is lost when the server restarts.
import { randomInt } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { adminApp } from "./firebase.js";
import type { TeacherContent } from "./teacherContent.js";

/** How long results are kept. */
export const KEEP_DAYS = 30;
export const KEEP_MS = KEEP_DAYS * 24 * 60 * 60 * 1000;

export type Level = "fundamental" | "medium" | "hard";

/** One question a student answered (or had open when the match ended). */
export interface AttemptRecord {
  /** 1, 2, 3… in the order they were answered */
  n: number;
  questionId: string;
  locationLabel: string;
  locationType: string;
  level: Level;
  kind: "choice" | "math";
  text: string;
  /** Multiple choice: the options in the order the student saw them */
  choices?: string[];
  /** The student's answer as they gave it; missing when not finished */
  given?: string;
  /** null = still open when everyone was teleported (not finished) */
  correct: boolean | null;
  /** What a correct answer earned, e.g. "+4 living, +1 supply"; empty when wrong or not finished */
  reward: string;
  /** Shown with every finished question; missing when not finished */
  correctAnswer?: string;
  explanation?: string;
  /** Seconds into the match */
  atSeconds: number;
}

export interface LevelCount {
  attempted: number;
  correct: number;
}

export interface PlayerRecord {
  name: string;
  /** The player's color as a number, e.g. 0x5b6cff */
  color: number;
  rank: number;
  step: number;
  living: number;
  treasure: number;
  total: number;
  /** Checkpoints where they had no supply and lost living points */
  hungry: number;
  levels: Record<Level, LevelCount>;
  attempts: AttemptRecord[];
}

export interface MatchRecord {
  id: string;
  code: string;
  themeId: string;
  themeName: string;
  startedAt: number;
  endedAt: number;
  expiresAt: number;
  playerCount: number;
  /** A short ranking for the match list */
  top: { name: string; rank: number; total: number }[];
  /**
   * The teacher whose class code the room used; "" = no class code (no teacher sees it).
   * Missing = saved before teacher accounts existed (the first teacher to give the old password takes these).
   */
  teacherUid?: string;
  classCode?: string;
  /** The class's name when the match was played */
  className?: string;
}

export interface Teacher {
  uid: string;
  email: string;
  name: string;
  createdAt: number;
}

export interface ClassCode {
  /** 8 characters without the dash, e.g. K7P2QX9M (shown as K7P2-QX9M) */
  code: string;
  name: string;
  teacherUid: string;
  createdAt: number;
}

/** Letters and digits that can't be mixed up (no I, L, O, 0, 1). */
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CLASS_CODE_LENGTH = 8;
export const newClassCode = () => Array.from({ length: CLASS_CODE_LENGTH }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
/** "k7p2-qx9m " → "K7P2QX9M"; null when it can't be a class code. */
export function normalizeClassCode(input: unknown): string | null {
  const s = String(input ?? "").toUpperCase().replace(/[\s-]/g, "");
  return s.length === CLASS_CODE_LENGTH && [...s].every((c) => CODE_CHARS.includes(c)) ? s : null;
}
export const showClassCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export interface StoredReview extends PlayerRecord {
  matchId: string;
  expiresAt: number;
}

export interface ResultsStore {
  /** "firestore" or "memory" */
  readonly kind: string;
  saveMatch(match: MatchRecord, players: { token: string; record: PlayerRecord }[]): Promise<void>;
  /** A teacher's matches, newest first */
  listMatches(teacherUid: string): Promise<MatchRecord[]>;
  getMatch(id: string): Promise<{ match: MatchRecord; players: PlayerRecord[] } | null>;
  getReview(token: string): Promise<{ match: MatchRecord; player: PlayerRecord } | null>;
  deleteMatch(id: string): Promise<void>;
  /** Removes results older than KEEP_DAYS; returns how many matches went. */
  deleteExpired(now: number): Promise<number>;

  saveTeacher(t: Teacher): Promise<void>;
  listClasses(teacherUid: string): Promise<ClassCode[]>;
  getClass(code: string): Promise<ClassCode | null>;
  saveClass(c: ClassCode): Promise<void>;
  deleteClass(code: string): Promise<void>;
  /** Matches saved before teacher accounts existed (no owner yet) */
  unownedMatches(): Promise<MatchRecord[]>;
  setMatchOwner(id: string, teacherUid: string): Promise<void>;

  /** A teacher's own questions and settings for one world (null = the originals) */
  getContent(teacherUid: string, themeId: string): Promise<TeacherContent | null>;
  saveContent(teacherUid: string, themeId: string, content: TeacherContent): Promise<void>;
}

const byRank = (a: PlayerRecord, b: PlayerRecord) => a.rank - b.rank || a.name.localeCompare(b.name);
const stripReview = ({ matchId: _m, expiresAt: _e, ...player }: StoredReview): PlayerRecord => player;

export class MemoryResultsStore implements ResultsStore {
  readonly kind = "memory";
  private matches = new Map<string, MatchRecord>();
  private reviews = new Map<string, StoredReview>();

  async saveMatch(match: MatchRecord, players: { token: string; record: PlayerRecord }[]) {
    this.matches.set(match.id, match);
    for (const { token, record } of players) this.reviews.set(token, { ...record, matchId: match.id, expiresAt: match.expiresAt });
  }
  async listMatches(teacherUid: string) {
    const now = Date.now();
    return [...this.matches.values()].filter((m) => m.teacherUid === teacherUid && m.expiresAt > now).sort((a, b) => b.endedAt - a.endedAt);
  }
  async getMatch(id: string) {
    const match = this.matches.get(id);
    if (!match || match.expiresAt <= Date.now()) return null;
    const players = [...this.reviews.values()].filter((r) => r.matchId === id).map(stripReview).sort(byRank);
    return { match, players };
  }
  async getReview(token: string) {
    const r = this.reviews.get(token);
    const match = r && this.matches.get(r.matchId);
    if (!r || !match || match.expiresAt <= Date.now()) return null;
    return { match, player: stripReview(r) };
  }
  async deleteMatch(id: string) {
    this.matches.delete(id);
    for (const [token, r] of this.reviews) if (r.matchId === id) this.reviews.delete(token);
  }
  async deleteExpired(now: number) {
    const old = [...this.matches.values()].filter((m) => m.expiresAt <= now);
    for (const m of old) await this.deleteMatch(m.id);
    return old.length;
  }

  private teachers = new Map<string, Teacher>();
  private classes = new Map<string, ClassCode>();
  async saveTeacher(t: Teacher) {
    this.teachers.set(t.uid, { ...t, createdAt: this.teachers.get(t.uid)?.createdAt ?? t.createdAt });
  }
  async listClasses(teacherUid: string) {
    return [...this.classes.values()].filter((c) => c.teacherUid === teacherUid).sort((a, b) => a.createdAt - b.createdAt);
  }
  async getClass(code: string) {
    return this.classes.get(code) ?? null;
  }
  async saveClass(c: ClassCode) {
    this.classes.set(c.code, c);
  }
  async deleteClass(code: string) {
    this.classes.delete(code);
  }
  async unownedMatches() {
    const now = Date.now();
    return [...this.matches.values()].filter((m) => m.teacherUid === undefined && m.expiresAt > now);
  }
  async setMatchOwner(id: string, teacherUid: string) {
    const m = this.matches.get(id);
    if (m) m.teacherUid = teacherUid;
  }

  private content = new Map<string, TeacherContent>();
  async getContent(teacherUid: string, themeId: string) {
    const c = this.content.get(`${teacherUid}__${themeId}`);
    return c ? structuredClone(c) : null;
  }
  async saveContent(teacherUid: string, themeId: string, content: TeacherContent) {
    this.content.set(`${teacherUid}__${themeId}`, structuredClone(content));
  }
}

/**
 * Firestore layout:
 *   matches/{matchId}  – MatchRecord
 *   reviews/{token}    – one student's PlayerRecord + matchId + expiresAt (the token is the student's private link)
 * Only this server reads and writes them (the Firebase Admin SDK); the database rules can deny everyone else.
 */
export class FirestoreResultsStore implements ResultsStore {
  readonly kind = "firestore";
  constructor(private db: Firestore) {}

  async saveMatch(match: MatchRecord, players: { token: string; record: PlayerRecord }[]) {
    const batch = this.db.batch();
    batch.set(this.db.collection("matches").doc(match.id), clean(match));
    for (const { token, record } of players) {
      batch.set(this.db.collection("reviews").doc(token), clean({ ...record, matchId: match.id, expiresAt: match.expiresAt }));
    }
    await batch.commit();
  }
  async listMatches(teacherUid: string) {
    // One filter only, so Firestore needs no extra index; sorted here.
    const snap = await this.db.collection("matches").where("teacherUid", "==", teacherUid).limit(1000).get();
    const now = Date.now();
    return snap.docs
      .map((d) => d.data() as MatchRecord)
      .filter((m) => m.expiresAt > now)
      .sort((a, b) => b.endedAt - a.endedAt);
  }
  async getMatch(id: string) {
    const doc = await this.db.collection("matches").doc(id).get();
    const match = doc.data() as MatchRecord | undefined;
    if (!match || match.expiresAt <= Date.now()) return null;
    const snap = await this.db.collection("reviews").where("matchId", "==", id).get();
    return { match, players: snap.docs.map((d) => stripReview(d.data() as StoredReview)).sort(byRank) };
  }
  async getReview(token: string) {
    const doc = await this.db.collection("reviews").doc(token).get();
    const r = doc.data() as StoredReview | undefined;
    if (!r || r.expiresAt <= Date.now()) return null;
    const m = await this.db.collection("matches").doc(r.matchId).get();
    const match = m.data() as MatchRecord | undefined;
    if (!match) return null;
    return { match, player: stripReview(r) };
  }
  async deleteMatch(id: string) {
    const snap = await this.db.collection("reviews").where("matchId", "==", id).get();
    const batch = this.db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(this.db.collection("matches").doc(id));
    await batch.commit();
  }
  async deleteExpired(now: number) {
    const reviews = await this.db.collection("reviews").where("expiresAt", "<=", now).limit(400).get();
    const matches = await this.db.collection("matches").where("expiresAt", "<=", now).limit(100).get();
    if (reviews.empty && matches.empty) return 0;
    const batch = this.db.batch();
    reviews.docs.forEach((d) => batch.delete(d.ref));
    matches.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return matches.size;
  }

  async saveTeacher(t: Teacher) {
    const ref = this.db.collection("teachers").doc(t.uid);
    const old = await ref.get();
    await ref.set(clean({ ...t, createdAt: (old.data() as Teacher | undefined)?.createdAt ?? t.createdAt }));
  }
  async listClasses(teacherUid: string) {
    const snap = await this.db.collection("classes").where("teacherUid", "==", teacherUid).get();
    return snap.docs.map((d) => d.data() as ClassCode).sort((a, b) => a.createdAt - b.createdAt);
  }
  async getClass(code: string) {
    const doc = await this.db.collection("classes").doc(code).get();
    return (doc.data() as ClassCode | undefined) ?? null;
  }
  async saveClass(c: ClassCode) {
    await this.db.collection("classes").doc(c.code).set(clean(c));
  }
  async deleteClass(code: string) {
    await this.db.collection("classes").doc(code).delete();
  }
  async unownedMatches() {
    // Earlier matches have no teacherUid field at all, which Firestore can't filter on: read them all (few).
    const snap = await this.db.collection("matches").limit(1000).get();
    const now = Date.now();
    return snap.docs.map((d) => d.data() as MatchRecord).filter((m) => m.teacherUid === undefined && m.expiresAt > now);
  }
  async setMatchOwner(id: string, teacherUid: string) {
    await this.db.collection("matches").doc(id).update({ teacherUid });
  }

  /** teacherContent/{uid}__{themeId}: the teacher's settings and questions for that world */
  async getContent(teacherUid: string, themeId: string) {
    const doc = await this.db.collection("teacherContent").doc(`${teacherUid}__${themeId}`).get();
    return (doc.data() as TeacherContent | undefined) ?? null;
  }
  async saveContent(teacherUid: string, themeId: string, content: TeacherContent) {
    await this.db.collection("teacherContent").doc(`${teacherUid}__${themeId}`).set(clean(content));
  }
}

/** Firestore refuses `undefined` values: leave those fields out. */
function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

let store: Promise<ResultsStore> | null = null;

/** The results store for this server: Firestore if a Firebase key is set up, otherwise memory. */
export function resultsStore(): Promise<ResultsStore> {
  store ??= (async () => {
    const app = await adminApp();
    if (app) {
      const { getFirestore } = await import("firebase-admin/firestore");
      console.log(`Results and teachers are saved in Firestore (project ${app.options.projectId ?? "?"}).`);
      return new FirestoreResultsStore(getFirestore(app));
    }
    console.log("No Firebase key found: results and teachers are kept in memory only and are lost when the server restarts.");
    return new MemoryResultsStore();
  })();
  return store;
}

/** For tests: start each run with an empty memory store. */
export function useMemoryStoreForTests() {
  const s = new MemoryResultsStore();
  store = Promise.resolve(s);
  return s;
}
