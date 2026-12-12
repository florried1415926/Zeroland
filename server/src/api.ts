// The web API behind the teacher results page and each student's "Review my answers" page.
import { createHash, timingSafeEqual } from "node:crypto";
import express, { type Application, type Request, type Response } from "express";
import { KEEP_DAYS, resultsStore } from "./results.js";

/** Wrong teacher passwords allowed per address before a pause. */
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; since: number }>();

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Checks the teacher password (sent as the x-teacher-password header). Answers the request itself when it fails. */
function teacherOk(req: Request, res: Response): boolean {
  const password = process.env.TEACHER_PASSWORD ?? "";
  if (!password) {
    res.status(503).json({ error: "no-password", message: "The teacher password isn't set up on the server yet (TEACHER_PASSWORD in Render)." });
    return false;
  }
  const ip = req.ip ?? "?";
  const now = Date.now();
  const f = failures.get(ip);
  if (f && now - f.since > FAILURE_WINDOW_MS) failures.delete(ip);
  if ((failures.get(ip)?.count ?? 0) >= MAX_FAILURES) {
    res.status(429).json({ error: "too-many", message: "Too many wrong passwords. Try again in 15 minutes." });
    return false;
  }
  const given = String(req.get("x-teacher-password") ?? "");
  if (!timingSafeEqual(digest(given), digest(password))) {
    const entry = failures.get(ip) ?? { count: 0, since: now };
    entry.count += 1;
    failures.set(ip, entry);
    res.status(401).json({ error: "wrong-password", message: "That password isn't right." });
    return false;
  }
  failures.delete(ip);
  return true;
}

const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;
const MATCH_ID = /^[0-9a-f-]{36}$/;

async function handle(res: Response, work: () => Promise<unknown>) {
  try {
    await work();
  } catch (e) {
    console.error("Results API error:", e);
    res.status(500).json({ error: "server", message: "Something went wrong reading the results. Try again in a moment." });
  }
}

export function registerApi(app: Application) {
  // Render sits in front of this server: take the visitor's address from it, for the password limit.
  app.set("trust proxy", 1);
  app.use("/api", express.json({ limit: "10kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Teacher: check the password and say where results are kept.
  app.get("/api/teacher/check", (req, res) =>
    handle(res, async () => {
      if (!teacherOk(req, res)) return;
      const store = await resultsStore();
      res.json({ ok: true, storage: store.kind, keepDays: KEEP_DAYS });
    }),
  );

  app.get("/api/teacher/matches", (req, res) =>
    handle(res, async () => {
      if (!teacherOk(req, res)) return;
      const store = await resultsStore();
      res.json({ storage: store.kind, keepDays: KEEP_DAYS, matches: await store.listMatches() });
    }),
  );

  app.get("/api/teacher/matches/:id", (req, res) =>
    handle(res, async () => {
      if (!teacherOk(req, res)) return;
      if (!MATCH_ID.test(req.params.id)) return void res.status(404).json({ error: "not-found" });
      const found = await (await resultsStore()).getMatch(req.params.id);
      if (!found) return void res.status(404).json({ error: "not-found", message: "That match isn't saved (it may be older than 30 days)." });
      res.json(found);
    }),
  );

  app.delete("/api/teacher/matches/:id", (req, res) =>
    handle(res, async () => {
      if (!teacherOk(req, res)) return;
      if (!MATCH_ID.test(req.params.id)) return void res.status(404).json({ error: "not-found" });
      await (await resultsStore()).deleteMatch(req.params.id);
      res.json({ ok: true });
    }),
  );

  // Student: their own review, by the private link they got at the end of the match. No one else's.
  app.get("/api/review/:token", (req, res) =>
    handle(res, async () => {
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
    }),
  );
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
