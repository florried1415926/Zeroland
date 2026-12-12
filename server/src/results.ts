// Saved match results: one record per match for the teacher, and one per student for their own review.
// Stored in Firestore when the server has Firebase credentials; otherwise kept in memory (local testing),
// which is lost when the server restarts.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Firestore } from "firebase-admin/firestore";
import { ROOT } from "./content.js";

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
}

export interface StoredReview extends PlayerRecord {
  matchId: string;
  expiresAt: number;
}

export interface ResultsStore {
  /** "firestore" or "memory" */
  readonly kind: string;
  saveMatch(match: MatchRecord, players: { token: string; record: PlayerRecord }[]): Promise<void>;
  listMatches(): Promise<MatchRecord[]>;
  getMatch(id: string): Promise<{ match: MatchRecord; players: PlayerRecord[] } | null>;
  getReview(token: string): Promise<{ match: MatchRecord; player: PlayerRecord } | null>;
  deleteMatch(id: string): Promise<void>;
  /** Removes results older than KEEP_DAYS; returns how many matches went. */
  deleteExpired(now: number): Promise<number>;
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
  async listMatches() {
    const now = Date.now();
    return [...this.matches.values()].filter((m) => m.expiresAt > now).sort((a, b) => b.endedAt - a.endedAt);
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
  async listMatches() {
    const snap = await this.db.collection("matches").orderBy("endedAt", "desc").limit(300).get();
    const now = Date.now();
    return snap.docs.map((d) => d.data() as MatchRecord).filter((m) => m.expiresAt > now);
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
}

/** Firestore refuses `undefined` values: leave those fields out. */
function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Where the Firebase key can come from: an environment variable holding the JSON, or a file (Render "Secret File"). */
function readServiceAccount(): Record<string, string> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw?.trim()) return JSON.parse(raw);
  const files = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    "/etc/secrets/firebase-service-account.json",
    path.join(ROOT, "firebase-service-account.json"),
  ].filter(Boolean) as string[];
  for (const f of files) if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  return null;
}

let store: ResultsStore | null = null;

/** The results store for this server: Firestore if a Firebase key is set up, otherwise memory. */
export async function resultsStore(): Promise<ResultsStore> {
  if (store) return store;
  let account: Record<string, string> | null = null;
  try {
    account = readServiceAccount();
  } catch (e) {
    console.error("The Firebase key could not be read; results are kept in memory only.", e);
  }
  if (account && process.env.ZEROLAND_TEST !== "1") {
    const { initializeApp, cert } = await import("firebase-admin/app");
    const { getFirestore } = await import("firebase-admin/firestore");
    const app = initializeApp({ credential: cert(account as any) });
    store = new FirestoreResultsStore(getFirestore(app));
    console.log(`Match results are saved in Firestore (project ${account.project_id}).`);
  } else {
    store = new MemoryResultsStore();
    console.log("No Firebase key found: match results are kept in memory only and are lost when the server restarts.");
  }
  return store;
}

/** For tests: start each run with an empty memory store. */
export function useMemoryStoreForTests() {
  store = new MemoryResultsStore();
  return store;
}
