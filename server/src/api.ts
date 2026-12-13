// The web API behind the teacher page (Google sign-in) and each student's "Review my answers" page.
import { createHash, timingSafeEqual } from "node:crypto";
import express, { type Application, type Request, type Response } from "express";
import { adminApp, webConfig } from "./firebase.js";
import { loadTheme } from "./content.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { checkQuestions, checkSettings, MIN_BACKUPS } from "./teacherContent.js";
import {
  KEEP_DAYS, newClassCode, normalizeClassCode, resultsStore, showClassCode, type ClassCode, type ResultsStore,
} from "./results.js";

const testMode = () => process.env.ZEROLAND_TEST === "1";

interface SignedIn {
  uid: string;
  email: string;
  name: string;
}

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The signed-in teacher, from the Google sign-in token the teacher page sends (Authorization: Bearer …). */
async function teacherFrom(req: Request): Promise<SignedIn> {
  const token = /^Bearer (.+)$/.exec(req.get("authorization") ?? "")?.[1] ?? "";
  if (!token) throw new HttpError(401, "signed-out", "Please sign in.");
  // Local testing only: "test:<email>" stands in for a Google sign-in.
  if (testMode() && token.startsWith("test:")) {
    const email = token.slice(5).toLowerCase();
    return { uid: `test-${email}`, email, name: email.split("@")[0] };
  }
  const app = await adminApp();
  if (!app) throw new HttpError(503, "no-firebase", "Teacher sign-in isn't set up on the server yet (the Firebase key is missing).");
  const { getAuth } = await import("firebase-admin/auth");
  try {
    const t = await getAuth(app).verifyIdToken(token);
    return { uid: t.uid, email: t.email ?? "", name: (t.name as string | undefined) ?? t.email ?? "Teacher" };
  } catch {
    throw new HttpError(401, "signed-out", "Your sign-in has expired. Please sign in again.");
  }
}

/** Runs a teacher request: signed in, then the work; errors become clear messages. */
function teacherRoute(work: (t: SignedIn, store: ResultsStore, req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const teacher = await teacherFrom(req);
      const store = await resultsStore();
      res.json((await work(teacher, store, req)) ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return void res.status(e.status).json({ error: e.code, message: e.message });
      console.error("Teacher API error:", e);
      res.status(500).json({ error: "server", message: "Something went wrong. Try again in a moment." });
    }
  };
}

/** A class of this teacher's, or a 404. */
async function ownClass(store: ResultsStore, teacher: SignedIn, raw: string): Promise<ClassCode> {
  const code = normalizeClassCode(raw);
  const c = code ? await store.getClass(code) : null;
  if (!c || c.teacherUid !== teacher.uid) throw new HttpError(404, "not-found", "That class code isn't one of yours.");
  return c;
}

const className = (raw: unknown) => {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (!name) throw new HttpError(400, "bad-name", "Give the class a name, like Period 2.");
  return name;
};

// The old shared teacher password, now only for moving the matches saved before teacher accounts.
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; since: number }>();
const digest = (s: string) => createHash("sha256").update(s).digest();
function checkOldPassword(req: Request, given: string) {
  const password = process.env.TEACHER_PASSWORD ?? "";
  if (!password) throw new HttpError(400, "no-password", "There's no earlier teacher password on the server, so there's nothing to move.");
  const ip = req.ip ?? "?";
  const now = Date.now();
  const f = failures.get(ip);
  if (f && now - f.since > FAILURE_WINDOW_MS) failures.delete(ip);
  if ((failures.get(ip)?.count ?? 0) >= MAX_FAILURES) throw new HttpError(429, "too-many", "Too many wrong passwords. Try again in 15 minutes.");
  if (!timingSafeEqual(digest(given), digest(password))) {
    const entry = failures.get(ip) ?? { count: 0, since: now };
    entry.count += 1;
    failures.set(ip, entry);
    throw new HttpError(401, "wrong-password", "That password isn't right.");
  }
  failures.delete(ip);
}

const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;
const MATCH_ID = /^[0-9a-f-]{36}$/;

export function registerApi(app: Application) {
  // Render sits in front of this server: take the visitor's address from it, for the password limit.
  app.set("trust proxy", 1);
  // A teacher's whole question set can be a few dozen KB; everything else is small.
  app.use("/api/teacher/content", express.json({ limit: "400kb" }));
  app.use("/api", express.json({ limit: "10kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // What the teacher page needs to show Google sign-in.
  app.get("/api/config", (_req, res) => {
    res.json({ firebase: webConfig(), testSignIn: testMode() });
  });

  // ---------- Teacher (signed in with Google) ----------

  app.get(
    "/api/teacher/me",
    teacherRoute(async (t, store) => {
      await store.saveTeacher({ uid: t.uid, email: t.email, name: t.name, createdAt: Date.now() });
      const unowned = process.env.TEACHER_PASSWORD ? (await store.unownedMatches()).length : 0;
      return { ...t, storage: store.kind, keepDays: KEEP_DAYS, unownedMatches: unowned };
    }),
  );

  app.get(
    "/api/teacher/classes",
    teacherRoute(async (t, store) => ({ classes: (await store.listClasses(t.uid)).map((c) => ({ ...c, shown: showClassCode(c.code) })) })),
  );

  app.post(
    "/api/teacher/classes",
    teacherRoute(async (t, store, req) => {
      const name = className(req.body?.name);
      if ((await store.listClasses(t.uid)).length >= 30) throw new HttpError(400, "too-many", "You have 30 class codes already. Delete one you no longer use.");
      let code = newClassCode();
      for (let i = 0; i < 5 && (await store.getClass(code)); i++) code = newClassCode();
      const c: ClassCode = { code, name, teacherUid: t.uid, createdAt: Date.now() };
      await store.saveClass(c);
      return { class: { ...c, shown: showClassCode(code) } };
    }),
  );

  app.patch(
    "/api/teacher/classes/:code",
    teacherRoute(async (t, store, req) => {
      const c = await ownClass(store, t, String(req.params.code));
      await store.saveClass({ ...c, name: className(req.body?.name) });
    }),
  );

  // Deleting a class code: new rooms can't use it; its saved matches stay until they expire or are deleted.
  app.delete(
    "/api/teacher/classes/:code",
    teacherRoute(async (t, store, req) => {
      const c = await ownClass(store, t, String(req.params.code));
      await store.deleteClass(c.code);
    }),
  );

  app.get(
    "/api/teacher/matches",
    teacherRoute(async (t, store) => ({ storage: store.kind, keepDays: KEEP_DAYS, matches: await store.listMatches(t.uid) })),
  );

  const ownMatch = async (store: ResultsStore, t: SignedIn, id: string) => {
    const found = MATCH_ID.test(id) ? await store.getMatch(id) : null;
    if (!found || found.match.teacherUid !== t.uid) {
      throw new HttpError(404, "not-found", "That match isn't saved under your classes (it may be older than 30 days).");
    }
    return found;
  };

  app.get(
    "/api/teacher/matches/:id",
    teacherRoute(async (t, store, req) => ownMatch(store, t, String(req.params.id))),
  );

  app.delete(
    "/api/teacher/matches/:id",
    teacherRoute(async (t, store, req) => {
      await ownMatch(store, t, String(req.params.id));
      await store.deleteMatch(String(req.params.id));
    }),
  );

  // ---------- The teacher's own questions and settings (used by every room with their class codes) ----------

  const themeFor = (req: Request) => {
    const id = String(req.query.theme ?? req.body?.theme ?? "unit-circle");
    try {
      return loadTheme(id);
    } catch {
      throw new HttpError(404, "no-theme", "Unknown world.");
    }
  };

  app.get(
    "/api/teacher/content",
    teacherRoute(async (t, store, req) => {
      const theme = themeFor(req);
      const mine = await store.getContent(t.uid, theme.map.id);
      return {
        themeId: theme.map.id,
        themeName: theme.map.name,
        locations: theme.map.locations.map((l) => ({ id: l.id, label: l.label, type: l.type })),
        minBackups: MIN_BACKUPS,
        defaults: { settings: DEFAULT_SETTINGS, questions: theme.questions },
        mine: { settings: mine?.settings ?? null, questions: mine?.questions ?? null, updatedAt: mine?.updatedAt ?? null },
      };
    }),
  );

  app.put(
    "/api/teacher/content/settings",
    teacherRoute(async (t, store, req) => {
      const theme = themeFor(req);
      const { settings, errors } = checkSettings(req.body?.settings);
      if (!settings) return { ok: false, errors };
      const mine = (await store.getContent(t.uid, theme.map.id)) ?? { updatedAt: 0 };
      await store.saveContent(t.uid, theme.map.id, { ...mine, settings, updatedAt: Date.now() });
      return { ok: true, settings };
    }),
  );

  app.delete(
    "/api/teacher/content/settings",
    teacherRoute(async (t, store, req) => {
      const theme = themeFor(req);
      const mine = await store.getContent(t.uid, theme.map.id);
      if (mine) await store.saveContent(t.uid, theme.map.id, { questions: mine.questions, updatedAt: Date.now() });
    }),
  );

  // Check a question set without saving (the editor and the spreadsheet preview use this).
  app.post(
    "/api/teacher/content/questions/check",
    teacherRoute(async (_t, _store, req) => checkQuestions(req.body?.questions, themeFor(req))),
  );

  app.put(
    "/api/teacher/content/questions",
    teacherRoute(async (t, store, req) => {
      const theme = themeFor(req);
      const result = checkQuestions(req.body?.questions, theme);
      if (result.setErrors.length || result.checks.some((c) => c.errors.length)) return { ok: false, ...result };
      const mine = (await store.getContent(t.uid, theme.map.id)) ?? { updatedAt: 0 };
      await store.saveContent(t.uid, theme.map.id, { ...mine, questions: result.questions, updatedAt: Date.now() });
      return { ok: true, ...result };
    }),
  );

  app.delete(
    "/api/teacher/content/questions",
    teacherRoute(async (t, store, req) => {
      const theme = themeFor(req);
      const mine = await store.getContent(t.uid, theme.map.id);
      if (mine) await store.saveContent(t.uid, theme.map.id, { settings: mine.settings, updatedAt: Date.now() });
    }),
  );

  // One time: matches saved before teacher accounts move to whoever gives the earlier teacher password.
  app.post(
    "/api/teacher/claim",
    teacherRoute(async (t, store, req) => {
      checkOldPassword(req, String(req.body?.password ?? ""));
      const list = await store.unownedMatches();
      for (const m of list) await store.setMatchOwner(m.id, t.uid);
      return { moved: list.length };
    }),
  );

  // ---------- Student: their own review, by the private link from the end of the match ----------

  app.get("/api/review/:token", async (req, res) => {
    try {
      if (!TOKEN.test(req.params.token)) return void res.status(404).json({ error: "not-found" });
      const found = await (await resultsStore()).getReview(req.params.token);
      if (!found) {
        return void res.status(404).json({ error: "not-found", message: "These results aren't available. Results are kept for 30 days." });
      }
      const { match, player } = found;
      res.json({
        match: {
          code: match.code, themeName: match.themeName, startedAt: match.startedAt, endedAt: match.endedAt,
          expiresAt: match.expiresAt, playerCount: match.playerCount,
        },
        player,
      });
    } catch (e) {
      console.error("Review API error:", e);
      res.status(500).json({ error: "server", message: "Something went wrong reading the results. Try again in a moment." });
    }
  });
}

/** Deletes results older than 30 days now, and every 6 hours after. */
export function startCleanup() {
  const run = async () => {
    try {
      const n = await (await resultsStore()).deleteExpired(Date.now());
      if (n) console.log(`Deleted ${n} match result(s) older than ${KEEP_DAYS} days.`);
    } catch (e) {
      console.error("Deleting old results failed:", e);
    }
  };
  void run();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
