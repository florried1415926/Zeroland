import { Room, type Client } from "colyseus";
import { schema, t, type SchemaType } from "@colyseus/schema";
import type { MapLocation } from "../../../shared/mapTypes.js";
import { INTERACT_RADIUS, PLAYER_SPEED, randomSpawn, resolveCollisions } from "../../../shared/movement.js";
import type { AnswerMsg, MoveMsg, OpenMsg, QuestionMsg, ResultMsg } from "../../../shared/protocol.js";
import { checkMathAnswer } from "../answers.js";
import { LEVELS, loadTheme, type Question, type Theme } from "../content.js";
import { DEFAULT_SETTINGS, type GameSettings } from "../settings.js";

// Milestone 3: the server runs a match. It owns the clock, checks every answer,
// and keeps every score, so nothing a browser sends can change a score directly.

export const MatchPlayer = schema({
  name: t.string(),
  x: t.number(),
  y: t.number(),
  living: t.number(),
  treasure: t.number(),
  supplies: t.number(),
  hasShelter: t.boolean(),
  /** location id → how many of its three questions this player has answered correctly */
  progress: t.map("number"),
}, "MatchPlayer");
export type MatchPlayer = SchemaType<typeof MatchPlayer>;

export const MatchState = schema({
  themeId: t.string(),
  themeName: t.string(),
  phase: t.string(), // "playing" | "ended"
  remainingMs: t.number(),
  players: t.map(MatchPlayer),
}, "MatchState");
export type MatchState = SchemaType<typeof MatchState>;

/** What the server knows about a player that the page must not see. */
interface PrivateInfo {
  open: { question: Question; location: MapLocation; choices?: string[]; correctIndex?: number } | null;
  /** location id → the question waiting there after a wrong answer */
  pending: Map<string, string>;
  seen: Set<string>;
  lastMoveAt: number;
}

const testMode = () => process.env.ZEROLAND_TEST === "1";

const REWARD_KIND = { food: "supply", water: "supply", shelter: "shelter", treasure: "treasure" } as const;

export class MatchRoom extends Room<{ state: MatchState }> {
  maxClients = 40;
  private theme!: Theme;
  private settings: GameSettings = DEFAULT_SETTINGS;
  private endsAt = 0;
  private priv = new Map<string, PrivateInfo>();

  onCreate(options: { themeId?: string; testMatchSeconds?: number }) {
    this.theme = loadTheme(options?.themeId ?? "unit-circle");
    // Automated tests may shorten the match; never honoured in normal use.
    if (testMode() && options?.testMatchSeconds) this.settings = { ...this.settings, matchSeconds: options.testMatchSeconds };
    this.setState(new MatchState());
    this.state.themeId = this.theme.map.id;
    this.state.themeName = this.theme.map.name;
    this.state.phase = "playing";
    this.endsAt = Date.now() + this.settings.matchSeconds * 1000;
    this.state.remainingMs = this.settings.matchSeconds * 1000;

    this.clock.setInterval(() => this.tick(), 250);

    this.onMessage("move", (client, msg: MoveMsg) => this.onMove(client, msg));
    this.onMessage("open", (client, msg: OpenMsg) => this.onOpen(client, msg));
    this.onMessage("answer", (client, msg: AnswerMsg) => this.onAnswer(client, msg));
    this.onMessage("close", (client) => {
      const p = this.priv.get(client.sessionId);
      if (p) p.open = null;
    });
  }

  onJoin(client: Client, options?: { name?: string; testSpawn?: { x: number; y: number } }) {
    const pos = testMode() && options?.testSpawn ? options.testSpawn : randomSpawn(this.theme.map);
    const player = new MatchPlayer();
    player.name = String(options?.name ?? "Player").trim().slice(0, 20) || "Player";
    player.x = pos.x;
    player.y = pos.y;
    player.living = this.settings.startingLiving;
    player.treasure = 0;
    player.supplies = 0;
    player.hasShelter = false;
    this.state.players.set(client.sessionId, player);
    this.priv.set(client.sessionId, { open: null, pending: new Map(), seen: new Set(), lastMoveAt: Date.now() });
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.priv.delete(client.sessionId);
  }

  private tick() {
    if (this.state.phase !== "playing") return;
    const left = Math.max(0, this.endsAt - Date.now());
    this.state.remainingMs = left;
    if (left === 0) {
      this.state.phase = "ended";
      for (const p of this.priv.values()) p.open = null; // unfinished questions don't count
    }
  }

  private onMove(client: Client, msg: MoveMsg) {
    const player = this.state.players.get(client.sessionId);
    const p = this.priv.get(client.sessionId);
    if (!player || !p || this.state.phase !== "playing" || p.open) return;
    if (!Number.isFinite(msg?.x) || !Number.isFinite(msg?.y)) return;
    const now = Date.now();
    const dt = Math.min(0.25, (now - p.lastMoveAt) / 1000); // a pause doesn't bank extra distance
    p.lastMoveAt = now;
    // Allow for network jitter, but not for teleporting across the map.
    const maxStep = PLAYER_SPEED * dt * 1.5 + 40;
    let dx = msg.x - player.x;
    let dy = msg.y - player.y;
    const d = Math.hypot(dx, dy);
    let corrected = false;
    if (d > maxStep) {
      dx = (dx / d) * maxStep;
      dy = (dy / d) * maxStep;
      corrected = true;
    }
    const next = resolveCollisions({ x: player.x + dx, y: player.y + dy }, this.theme.map);
    if (Math.hypot(next.x - (player.x + dx), next.y - (player.y + dy)) > 1) corrected = true;
    player.x = next.x;
    player.y = next.y;
    if (corrected) client.send("position", { x: next.x, y: next.y });
  }

  private onOpen(client: Client, msg: OpenMsg) {
    const player = this.state.players.get(client.sessionId);
    const p = this.priv.get(client.sessionId);
    if (!player || !p) return;
    if (this.state.phase !== "playing") return client.send("denied", { message: "The match is over." });
    const location = this.theme.map.locations.find((l) => l.id === msg?.locationId);
    if (!location) return;
    if (Math.hypot(player.x - location.x, player.y - location.y) > INTERACT_RADIUS + 40) {
      return client.send("denied", { message: "Walk closer to open this location." });
    }
    const done = player.progress.get(location.id) ?? 0;
    if (done >= LEVELS.length) return client.send("denied", { message: "You've answered every question here. Try another location." });

    const level = LEVELS[done];
    let question: Question | undefined;
    const pendingId = p.pending.get(location.id);
    if (pendingId) question = this.theme.questions.find((q) => q.id === pendingId);
    if (!question) question = this.theme.questions.find((q) => q.slot === location.id && q.level === level);
    if (!question) return client.send("denied", { message: "This location has no question yet." });

    let choices: string[] | undefined;
    let correctIndex: number | undefined;
    if (question.kind === "choice" && question.choices) {
      const order = shuffle(question.choices.map((_, i) => i));
      choices = order.map((i) => question!.choices![i]);
      correctIndex = order.indexOf(0);
    }
    p.open = { question, location, choices, correctIndex };
    p.seen.add(question.id);

    const out: QuestionMsg = {
      locationId: location.id,
      locationLabel: location.label,
      type: location.type,
      level,
      kind: question.kind,
      text: question.text,
      choices,
      reward: this.rewardText(location, done),
      isRetry: !!pendingId,
    };
    client.send("question", out);
  }

  private onAnswer(client: Client, msg: AnswerMsg) {
    const player = this.state.players.get(client.sessionId);
    const p = this.priv.get(client.sessionId);
    if (!player || !p || !p.open) return;
    if (this.state.phase !== "playing") {
      p.open = null;
      return;
    }
    const { question, location, correctIndex } = p.open;

    let correct: boolean;
    if (question.kind === "choice") {
      if (!Number.isInteger(msg?.choice)) return;
      correct = msg.choice === correctIndex;
    } else {
      const res = checkMathAnswer(String(msg?.text ?? "").slice(0, 80), question.answer);
      if (!res.ok) return client.send("invalid", { message: res.message });
      correct = res.correct;
    }

    const done = player.progress.get(location.id) ?? 0;
    p.open = null;
    let result: ResultMsg;
    if (correct) {
      const reward = this.rewardText(location, done);
      this.award(player, location, done);
      const nowDone = done + 1;
      player.progress.set(location.id, nowDone);
      p.pending.delete(location.id);
      result = {
        correct: true,
        reward,
        locationDone: nowDone >= LEVELS.length,
        nextLevel: nowDone < LEVELS.length ? LEVELS[nowDone] : undefined,
      };
    } else {
      const backup = this.pickBackup(location, LEVELS[done], p);
      if (backup) p.pending.set(location.id, backup.id);
      result = {
        correct: false,
        correctAnswer: question.answer,
        explanation: question.explanation,
        locationDone: false,
        nextLevel: LEVELS[done],
      };
    }
    client.send("result", result);
  }

  /** An unseen backup at the same level, for the right kind of location, never about this location's angle. */
  private pickBackup(location: MapLocation, level: string, p: PrivateInfo): Question | undefined {
    const pool = location.type === "treasure" ? "backup-treasure" : "backup-living";
    const fits = this.theme.questions.filter((q) => q.slot === pool && q.level === level && !q.avoidAt?.includes(location.id));
    const unseen = fits.filter((q) => !p.seen.has(q.id));
    if (unseen.length) return unseen[Math.floor(Math.random() * unseen.length)];
    // Every backup seen: reuse the one seen longest ago.
    const order = [...p.seen];
    return fits.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))[0];
  }

  private award(player: MatchPlayer, location: MapLocation, levelIndex: number) {
    const kind = REWARD_KIND[location.type];
    const pts = this.settings.points[kind][levelIndex];
    if (kind === "treasure") {
      player.treasure += pts;
    } else {
      player.living += pts;
    }
    if (kind === "supply") player.supplies += this.settings.suppliesPerQuestion;
    if (kind === "shelter" && levelIndex === 0) player.hasShelter = true;
  }

  private rewardText(location: MapLocation, levelIndex: number): string {
    const kind = REWARD_KIND[location.type];
    const pts = this.settings.points[kind][levelIndex];
    const parts: string[] = [];
    if (pts > 0) parts.push(`+${pts} ${kind === "treasure" ? "treasure" : "living"}`);
    if (kind === "supply") parts.push(`+${this.settings.suppliesPerQuestion} supply`);
    if (kind === "shelter" && levelIndex === 0) parts.push("shelter for the whole game");
    return parts.join(", ") || "no points";
  }
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
