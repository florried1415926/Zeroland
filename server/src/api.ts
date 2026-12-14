// The web API behind the teacher page (Google sign-in) and each student's "Review my answers" page.
import { createHash, timingSafeEqual } from "node:crypto";
import express, { type Application, type Request, type Response } from "express";
import { adminApp, webConfig } from "./firebase.js";
import { loadTheme, withFigures } from "./content.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { typeIcon } from "../../shared/mapTypes.js";
import { checkQuestions, checkSettings, effectiveQuestions, locationDegrees, MIN_BACKUPS, toOverrides } from "./teacherContent.js";
import {
  BUILT_IN_WORLDS, backgroundUrl, cleanMap, getTheme, isWorldId, mapProblems, newWorldId, newWorldMap, summary, type WorldRecord,
} from "./worlds.js";

/** Recently served backgrounds, so a class of 30 loading the same world reads Firestore once. */
const imageCache = new Map<string, { type: string; data: Buffer }>();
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
  app.use("/api/teacher/worlds", express.json({ limit: "4mb" }));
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
    teacherRoute(async (t, store, req) => {
      const found = await ownMatch(store, t, String(req.params.id));
      return { ...found, players: found.players.map((p) => withFigures(found.match.themeId, p)) };
    }),
  );

  app.delete(
    "/api/teacher/matches/:id",
    teacherRoute(async (t, store, req) => {
      await ownMatch(store, t, String(req.params.id));
      await store.deleteMatch(String(req.params.id));
    }),
  );

  // ---------- The teacher's own questions and settings (used by every room with their class codes) ----------

  /** The world a teacher works on: built-in, their own, or another teacher's public world. */
  const worldFor = async (req: Request, t: SignedIn, store: ResultsStore) => {
    const id = String(req.query.theme ?? req.body?.theme ?? "unit-circle");
    const found = await getTheme(id, (wid) => store.getWorld(wid));
    const w = found?.world;
    if (!found || (w && w.ownerUid !== t.uid && w.visibility !== "public")) throw new HttpError(404, "no-theme", "That world isn't available.");
    return { theme: found.theme, world: w ?? null, isOwner: !!w && w.ownerUid === t.uid };
  };

  /** A world's readiness: its map and its original questions are complete. */
  const refreshReady = (w: WorldRecord) => {
    const theme = { map: w.map, questions: w.questions };
    const q = checkQuestions(w.questions, theme);
    const bad = q.checks.filter((c) => c.errors.length).length;
    w.problems = [...mapProblems(w.map), ...q.setErrors, ...(bad ? [`${bad} question${bad === 1 ? " has" : "s have"} a problem to fix.`] : [])];
    w.ready = w.problems.length === 0;
  };

  app.get(
    "/api/teacher/content",
    teacherRoute(async (t, store, req) => {
      const { theme, world, isOwner } = await worldFor(req, t, store);
      const mine = await store.getContent(t.uid, theme.map.id);
      return {
        themeId: theme.map.id,
        themeName: theme.map.name,
        names: theme.map.names ?? {},
        icons: Object.fromEntries((["food", "water", "shelter", "treasure"] as const).map((t) => [t, typeIcon(theme.map, t)])),
        gatheringName: theme.map.playground.name,
        locations: theme.map.locations.map((l) => ({ id: l.id, label: l.label, type: l.type, angle: locationDegrees(l) !== undefined })),
        minBackups: MIN_BACKUPS,
        isOwner,
        ready: world ? world.ready : true,
        problems: world ? world.problems : [],
        defaults: { settings: DEFAULT_SETTINGS, questions: theme.questions },
        mine: {
          settings: mine?.settings ?? null,
          // The world's creator edits the originals themselves; everyone else has their own changes on top.
          questions: isOwner ? null : effectiveQuestions(theme.questions, mine),
          updatedAt: mine?.updatedAt ?? null,
        },
      };
    }),
  );

  app.put(
    "/api/teacher/content/settings",
    teacherRoute(async (t, store, req) => {
      const { theme } = await worldFor(req, t, store);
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
      const { theme } = await worldFor(req, t, store);
      const mine = await store.getContent(t.uid, theme.map.id);
      if (mine) await store.saveContent(t.uid, theme.map.id, { ...mine, settings: undefined, updatedAt: Date.now() });
    }),
  );

  // Check a question set without saving (the editor and the spreadsheet preview use this).
  // A world's creator may save an unfinished set (the world just isn't playable yet); everyone else keeps a full set.
  app.post(
    "/api/teacher/content/questions/check",
    teacherRoute(async (t, store, req) => {
      const { theme, isOwner } = await worldFor(req, t, store);
      return { ...checkQuestions(req.body?.questions, theme), setErrorsBlock: !isOwner };
    }),
  );

  app.put(
    "/api/teacher/content/questions",
    teacherRoute(async (t, store, req) => {
      const { theme, world, isOwner } = await worldFor(req, t, store);
      const result = checkQuestions(req.body?.questions, theme);
      const blocked = result.checks.some((c) => c.errors.length) || (!isOwner && result.setErrors.length > 0);
      if (blocked) return { ok: false, ...result, setErrorsBlock: !isOwner };
      if (isOwner && world) {
        world.questions = result.questions;
        world.updatedAt = Date.now();
        refreshReady(world);
        await store.saveWorld(world);
        return { ok: true, ...result, setErrorsBlock: false, ready: world.ready, problems: world.problems };
      }
      const mine = (await store.getContent(t.uid, theme.map.id)) ?? { updatedAt: 0 };
      const { questions: _legacy, ...rest } = mine;
      await store.saveContent(t.uid, theme.map.id, { ...rest, ...toOverrides(theme.questions, result.questions), updatedAt: Date.now() });
      return { ok: true, ...result, setErrorsBlock: true };
    }),
  );

  app.delete(
    "/api/teacher/content/questions",
    teacherRoute(async (t, store, req) => {
      const { theme } = await worldFor(req, t, store);
      const mine = await store.getContent(t.uid, theme.map.id);
      if (mine) await store.saveContent(t.uid, theme.map.id, { settings: mine.settings, updatedAt: Date.now() });
    }),
  );

  // ---------- Worlds (teachers build them; built-in ones come with the game) ----------

  /** The worlds a teacher can use with their classes: built-in, their own, and public ones they added. */
  const worldsFor = async (store: ResultsStore, uid: string) => {
    const own = await store.worldsOwnedBy(uid);
    const added = (await store.getTeacher(uid))?.addedWorlds ?? [];
    const others = (await Promise.all(added.map((id) => store.getWorld(id)))).filter(
      (w): w is WorldRecord => !!w && w.visibility === "public" && w.ownerUid !== uid,
    );
    return { own, others, added };
  };

  app.get(
    "/api/teacher/worlds",
    teacherRoute(async (t, store) => {
      const { own, others, added } = await worldsFor(store, t.uid);
      const pub = (await store.publicWorlds()).filter((w) => w.ownerUid !== t.uid && w.ready);
      return {
        builtIn: BUILT_IN_WORLDS.map((id) => ({ id, name: loadTheme(id).map.name })),
        mine: own.sort((a, b) => b.updatedAt - a.updatedAt).map(summary),
        added: others.map(summary),
        public: pub.sort((a, b) => b.updatedAt - a.updatedAt).map((w) => ({ ...summary(w), isAdded: added.includes(w.id) })),
      };
    }),
  );

  app.post(
    "/api/teacher/worlds",
    teacherRoute(async (t, store, req) => {
      if ((await store.worldsOwnedBy(t.uid)).length >= 20) throw new HttpError(400, "too-many", "You have 20 worlds already. Delete one you no longer use.");
      const name = String(req.body?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || "My new world";
      const id = newWorldId();
      const now = Date.now();
      const w: WorldRecord = {
        id, ownerUid: t.uid, ownerName: t.name, visibility: "private", map: newWorldMap(id, name), questions: [],
        imageVersion: 0, hasBackground: false, ready: false, problems: [], createdAt: now, updatedAt: now,
      };
      refreshReady(w);
      await store.saveWorld(w);
      return { world: w };
    }),
  );

  const ownWorld = async (store: ResultsStore, t: SignedIn, id: string) => {
    const w = isWorldId(id) ? await store.getWorld(id) : null;
    if (!w || w.ownerUid !== t.uid) throw new HttpError(404, "not-found", "That world isn't one of yours.");
    return w;
  };

  app.get(
    "/api/teacher/worlds/:id",
    teacherRoute(async (t, store, req) => ({ world: await ownWorld(store, t, String(req.params.id)) })),
  );

  app.put(
    "/api/teacher/worlds/:id",
    teacherRoute(async (t, store, req) => {
      const w = await ownWorld(store, t, String(req.params.id));
      w.map = cleanMap(req.body?.map, w.map);
      if (req.body?.visibility === "public" || req.body?.visibility === "private") w.visibility = req.body.visibility;
      w.ownerName = t.name;
      w.updatedAt = Date.now();
      refreshReady(w);
      await store.saveWorld(w);
      return { world: w };
    }),
  );

  // The background picture: the page shrinks it to 2400 × 1800 first (JPEG, about 1 MB at most).
  app.put(
    "/api/teacher/worlds/:id/background",
    teacherRoute(async (t, store, req) => {
      const w = await ownWorld(store, t, String(req.params.id));
      const type = String(req.body?.type ?? "");
      const data = String(req.body?.data ?? "");
      if (!/^image\/(jpeg|png|webp)$/.test(type) || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new HttpError(400, "bad-image", "That picture couldn't be read.");
      if (data.length > 3_000_000) throw new HttpError(400, "too-big", "That picture is too big, even after shrinking. Try a simpler picture.");
      await store.saveImage(w.id, data, type);
      imageCache.delete(w.id);
      w.imageVersion = Date.now();
      w.hasBackground = true;
      w.map = { ...w.map, background: backgroundUrl(w.id, w.imageVersion) };
      w.updatedAt = Date.now();
      await store.saveWorld(w);
      return { world: w };
    }),
  );

  app.delete(
    "/api/teacher/worlds/:id",
    teacherRoute(async (t, store, req) => {
      const w = await ownWorld(store, t, String(req.params.id));
      await store.deleteWorld(w.id);
      imageCache.delete(w.id);
    }),
  );

  // Use another teacher's public world with my classes (or stop using it).
  app.post(
    "/api/teacher/worlds/:id/add",
    teacherRoute(async (t, store, req) => {
      const id = String(req.params.id);
      const w = isWorldId(id) ? await store.getWorld(id) : null;
      if (!w || w.visibility !== "public") throw new HttpError(404, "not-found", "That world isn't public.");
      await store.saveTeacher({ uid: t.uid, email: t.email, name: t.name, createdAt: Date.now() });
      const added = (await store.getTeacher(t.uid))?.addedWorlds ?? [];
      if (!added.includes(id)) await store.setAddedWorlds(t.uid, [...added, id].slice(-50));
    }),
  );
  app.delete(
    "/api/teacher/worlds/:id/add",
    teacherRoute(async (t, store, req) => {
      const added = (await store.getTeacher(t.uid))?.addedWorlds ?? [];
      await store.setAddedWorlds(t.uid, added.filter((x) => x !== String(req.params.id)));
    }),
  );

  // ---------- Worlds for everyone (the start screen and the game page) ----------

  // The worlds a room can use: built-in ones, and with a class code that teacher's finished worlds.
  app.get("/api/worlds/available", async (req, res) => {
    try {
      const store = await resultsStore();
      type Choice = { id: string; name: string; owner?: string; background: string; description?: string; accent?: string; startView?: { size: string; position: string } };
      const list: Choice[] = BUILT_IN_WORLDS.map((id) => {
        const m = loadTheme(id).map;
        return { id, name: m.name, background: m.background, description: m.description, accent: m.accent, startView: m.startView };
      });
      const code = normalizeClassCode(req.query.classCode);
      const c = code ? await store.getClass(code) : null;
      if (c) {
        const { own, others } = await worldsFor(store, c.teacherUid);
        for (const w of [...own, ...others]) if (w.ready) list.push({ id: w.id, name: w.map.name, owner: w.ownerName, background: backgroundUrl(w.id, w.imageVersion), description: w.map.description });
      }
      res.json({ worlds: list, className: c?.name ?? null });
    } catch (e) {
      console.error("Worlds API error:", e);
      res.status(500).json({ error: "server" });
    }
  });

  // A world's map, for the game page (ids can't be guessed).
  app.get("/api/worlds/:id/map", async (req, res) => {
    try {
      const w = isWorldId(req.params.id) ? await (await resultsStore()).getWorld(req.params.id) : null;
      if (!w) return void res.status(404).json({ error: "not-found" });
      res.json({ map: w.map });
    } catch (e) {
      console.error("Worlds API error:", e);
      res.status(500).json({ error: "server" });
    }
  });

  app.get("/api/worlds/:id/background", async (req, res) => {
    try {
      const id = req.params.id;
      if (!isWorldId(id)) return void res.status(404).end();
      let img = imageCache.get(id);
      if (!img) {
        img = (await (await resultsStore()).getImage(id)) ?? undefined;
        if (!img) return void res.status(404).end();
        imageCache.set(id, img);
        if (imageCache.size > 20) imageCache.delete(imageCache.keys().next().value!);
      }
      // The address carries the picture's version, so browsers may keep it.
      res.set("Cache-Control", "public, max-age=604800, immutable");
      res.type(img.type).send(img.data);
    } catch (e) {
      console.error("Background error:", e);
      res.status(500).end();
    }
  });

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
          expiresAt: match.expiresAt, playerCount: match.playerCount, typeNames: match.typeNames ?? null,
        },
        player: withFigures(match.themeId, player),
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
