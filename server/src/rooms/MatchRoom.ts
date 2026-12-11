import { Room, matchMaker, type Client, type Deferred } from "colyseus";
import { schema, t, type SchemaType } from "@colyseus/schema";
import type { MapLocation } from "../../../shared/mapTypes.js";
import { INTERACT_RADIUS, PLAYER_SPEED, randomSpawn, resolveCollisions } from "../../../shared/movement.js";
import type { AnswerMsg, CheckpointMsg, MoveMsg, OpenMsg, QuestionMsg, ResultMsg } from "../../../shared/protocol.js";
import { checkMathAnswer } from "../answers.js";
import { LEVELS, loadTheme, type Question, type Theme } from "../content.js";
import { DEFAULT_SETTINGS, type GameSettings } from "../settings.js";

// One room = one match: a lobby while players join with the room code, then a
// 7-minute match. The server owns the clock, checks every answer and keeps every
// score, so nothing a browser sends can change a score directly.

export const MatchPlayer = schema({
  name: t.string(),
  color: t.number(),
  joinOrder: t.number(),
  x: t.number(),
  y: t.number(),
  living: t.number(),
  treasure: t.number(),
  supplies: t.number(),
  hasShelter: t.boolean(),
  /** false while the player's connection has dropped and the server is holding their place */
  connected: t.boolean(),
  /** Living points hit 0 at a checkpoint: treasure stays locked until a food, water or shelter question is answered */
  treasureLocked: t.boolean(),
  /** location id → how many of its three questions this player has answered correctly */
  progress: t.map("number"),
}, "MatchPlayer");
export type MatchPlayer = SchemaType<typeof MatchPlayer>;

export const MatchState = schema({
  code: t.string(),
  themeId: t.string(),
  themeName: t.string(),
  phase: t.string(), // "lobby" | "playing" | "ended"
  hostId: t.string(),
  remainingMs: t.number(),
  /** Checkpoints still to come, as the countdown clock will show them (ms left) */
  checkpointsLeftMs: t.array("number"),
  /** When the shelter check comes, as ms left on the clock; -1 once it has happened */
  shelterCheckLeftMs: t.number(),
  /** Living points lost without a supply at a checkpoint, and without shelter at the shelter check */
  supplyPenalty: t.number(),
  shelterPenalty: t.number(),
  players: t.map(MatchPlayer),
}, "MatchState");
export type MatchState = SchemaType<typeof MatchState>;

/** What the server knows about a player that the page must not see. */
interface PrivateInfo {
  open: { question: Question; location: MapLocation; choices?: string[]; correctIndex?: number; msg: QuestionMsg } | null;
  /** location id → the question waiting there after a wrong answer */
  pending: Map<string, string>;
  seen: Set<string>;
  lastMoveAt: number;
}

const testMode = () => process.env.ZEROLAND_TEST === "1";

// Room codes: 5 capital letters, without I, L and O (easily mixed up with 1 and 0).
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 5;

// Distinct, readable character colors, handed out in joining order.
const COLORS = [
  0x5b6cff, 0xe2463b, 0x2e9e5b, 0xf29b1d, 0x9b4dca, 0x1ba3b8, 0xd94c8a, 0x6d8a1f,
  0x3f51b5, 0xc0392b, 0x00897b, 0xef6c00, 0x7b1fa2, 0x0277bd, 0xad1457, 0x558b2f,
  0x5d4037, 0x455a64, 0xf4511e, 0x6a1b9a, 0x00838f, 0xc62828, 0x2e7d32, 0x283593,
  0x8e24aa, 0x00acc1, 0xd81b60, 0x7cb342, 0xfb8c00, 0x546e7a,
];

/** How long a dropped player's place is held in the lobby. During a match it is held until the end. */
const LOBBY_RECONNECT_SECONDS = 30;
const AFTER_MATCH_RECONNECT_SECONDS = 300;

const REWARD_KIND = { food: "supply", water: "supply", shelter: "shelter", treasure: "treasure" } as const;

export const MAX_PLAYERS = 40;

export class MatchRoom extends Room<{ state: MatchState }> {
  maxClients = MAX_PLAYERS;
  private theme!: Theme;
  private settings: GameSettings = DEFAULT_SETTINGS;
  private endsAt = 0;
  private joinCounter = 0;
  private priv = new Map<string, PrivateInfo>();
  /** session id → the held place of a player whose connection dropped */
  private held = new Map<string, Deferred<Client>>();
  private checkpointsDone = 0;
  private shelterChecked = false;

  async onCreate(options: { themeId?: string; testMatchSeconds?: number; testSettings?: Partial<GameSettings> }) {
    this.theme = loadTheme(options?.themeId ?? "unit-circle");
    // Automated tests may shorten the match; never honoured in normal use.
    if (testMode() && options?.testMatchSeconds) this.settings = { ...this.settings, matchSeconds: options.testMatchSeconds };
    if (testMode() && options?.testSettings) this.settings = { ...this.settings, ...options.testSettings };

    this.roomId = await this.uniqueCode();
    this.setState(new MatchState());
    this.state.code = this.roomId;
    this.state.themeId = this.theme.map.id;
    this.state.themeName = this.theme.map.name;
    this.state.phase = "lobby";
    this.state.hostId = "";
    this.state.remainingMs = this.settings.matchSeconds * 1000;
    this.state.supplyPenalty = this.settings.supplyPenalty;
    this.state.shelterPenalty = this.settings.shelterPenalty;
    this.resetCheckpointClock();

    this.clock.setInterval(() => this.tick(), 250);

    this.onMessage("start", (client) => this.onStart(client));
    this.onMessage("move", (client, msg: MoveMsg) => this.onMove(client, msg));
    this.onMessage("open", (client, msg: OpenMsg) => this.onOpen(client, msg));
    this.onMessage("answer", (client, msg: AnswerMsg) => this.onAnswer(client, msg));
    // Sent by the page after it reconnects: resend what it needs to carry on.
    this.onMessage("resume", (client) => this.onResume(client));
    this.onMessage("close", (client) => {
      const p = this.priv.get(client.sessionId);
      if (p) p.open = null;
    });
  }

  private async uniqueCode(): Promise<string> {
    for (let i = 0; i < 50; i++) {
      let code = "";
      for (let j = 0; j < CODE_LENGTH; j++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
      const taken = await matchMaker.query({ roomId: code });
      if (taken.length === 0) return code;
    }
    throw new Error("Couldn't find a free room code");
  }

  onJoin(client: Client, options?: { name?: string; testSpawn?: { x: number; y: number } }) {
    if (this.state.phase !== "lobby") {
      // After the start, only someone whose place is being held can come back in, by typing the same name.
      const oldId = this.heldPlaceFor(String(options?.name ?? ""));
      if (!oldId) throw new Error("This match has already started.");
      this.takeOver(oldId, client);
      return;
    }
    const player = new MatchPlayer();
    player.name = this.uniqueName(String(options?.name ?? ""));
    player.joinOrder = this.joinCounter++;
    player.color = this.freeColor();
    player.living = this.settings.startingLiving;
    player.treasure = 0;
    player.supplies = 0;
    player.hasShelter = false;
    player.connected = true;
    player.treasureLocked = false;
    if (testMode() && options?.testSpawn) {
      player.x = options.testSpawn.x;
      player.y = options.testSpawn.y;
    }
    this.state.players.set(client.sessionId, player);
    this.priv.set(client.sessionId, { open: null, pending: new Map(), seen: new Set(), lastMoveAt: Date.now() });
    if (!this.state.hostId) this.state.hostId = client.sessionId;
  }

  /** The connection dropped without the player choosing to leave: hold their place. */
  onDrop(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = false;
    const seconds =
      this.state.phase === "lobby"
        ? LOBBY_RECONNECT_SECONDS
        : Math.ceil(this.state.remainingMs / 1000) + AFTER_MATCH_RECONNECT_SECONDS;
    const place = this.allowReconnection(client, seconds);
    this.held.set(client.sessionId, place);
    place.then(
      () => this.held.delete(client.sessionId),
      () => this.held.delete(client.sessionId),
    );
  }

  /** The session id of a disconnected player with this name, if any. */
  private heldPlaceFor(rawName: string): string | null {
    const name = rawName.replace(/\s+/g, " ").trim().toLowerCase();
    if (!name) return null;
    for (const [id, p] of this.state.players.entries() as Iterable<[string, MatchPlayer]>) {
      if (!p.connected && this.held.has(id) && p.name.toLowerCase() === name) return id;
    }
    return null;
  }

  /** Moves a held player (scores, progress, position, host role) to a new connection. */
  private takeOver(oldId: string, client: Client) {
    const old = this.state.players.get(oldId)!;
    const player = new MatchPlayer();
    for (const key of ["name", "color", "joinOrder", "x", "y", "living", "treasure", "supplies", "hasShelter", "treasureLocked"] as const) {
      (player as any)[key] = (old as any)[key];
    }
    old.progress.forEach((v: number, k: string) => player.progress.set(k, v));
    player.connected = true;
    if (this.state.hostId === oldId) this.state.hostId = client.sessionId;
    const info = this.priv.get(oldId);
    this.priv.delete(oldId);
    this.state.players.delete(oldId);
    this.state.players.set(client.sessionId, player);
    this.priv.set(client.sessionId, info ?? { open: null, pending: new Map(), seen: new Set(), lastMoveAt: Date.now() });
    this.priv.get(client.sessionId)!.lastMoveAt = Date.now();
    // Give up the old held place; its onLeave finds nothing left to remove.
    const place = this.held.get(oldId);
    this.held.delete(oldId);
    place?.reject();
  }

  onReconnect(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
    const p = this.priv.get(client.sessionId);
    if (p) p.lastMoveAt = Date.now();
  }

  private onResume(client: Client) {
    const player = this.state.players.get(client.sessionId);
    const p = this.priv.get(client.sessionId);
    if (!player || !p) return;
    if (this.state.phase !== "lobby") client.send("position", { x: player.x, y: player.y });
    if (p.open && this.state.phase === "playing") client.send("question", p.open.msg);
  }

  /** The player left for good: chose to leave, or didn't come back in time. */
  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.priv.delete(client.sessionId);
    if (this.state.hostId === client.sessionId) {
      // The next player to have joined becomes host.
      let next = "";
      let order = Infinity;
      this.state.players.forEach((p: MatchPlayer, id: string) => {
        if (p.joinOrder < order) {
          order = p.joinOrder;
          next = id;
        }
      });
      this.state.hostId = next;
    }
  }

  /** Names stay as typed; a repeated name gets a number: Alex, Alex 2, Alex 3. */
  private uniqueName(raw: string): string {
    const base = raw.replace(/\s+/g, " ").trim().slice(0, 20) || "Player";
    const taken = new Set<string>();
    this.state.players.forEach((p: MatchPlayer) => taken.add(p.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) {
      const name = `${base} ${n}`;
      if (!taken.has(name.toLowerCase())) return name;
    }
  }

  private freeColor(): number {
    const used = new Set<number>();
    this.state.players.forEach((p: MatchPlayer) => used.add(p.color));
    return COLORS.find((c) => !used.has(c)) ?? COLORS[this.joinCounter % COLORS.length];
  }

  private onStart(client: Client) {
    if (this.state.phase !== "lobby") return;
    if (client.sessionId !== this.state.hostId) return client.send("denied", { message: "Only the host can start the match." });
    // Spread everyone over open ground, not on top of each other.
    const placed: { x: number; y: number }[] = [];
    this.state.players.forEach((p: MatchPlayer) => {
      if (testMode() && (p.x || p.y)) {
        placed.push({ x: p.x, y: p.y });
        return;
      }
      let pos = randomSpawn(this.theme.map);
      for (let i = 0; i < 30 && placed.some((q) => Math.hypot(q.x - pos.x, q.y - pos.y) < 90); i++) pos = randomSpawn(this.theme.map);
      placed.push(pos);
      p.x = pos.x;
      p.y = pos.y;
    });
    const now = Date.now();
    for (const info of this.priv.values()) info.lastMoveAt = now;
    this.state.phase = "playing";
    this.endsAt = now + this.settings.matchSeconds * 1000;
    this.state.remainingMs = this.settings.matchSeconds * 1000;
    // Joining after this point is limited in onJoin to players coming back to a held place.
  }

  /** Publishes when the checkpoints come, in countdown-clock terms (ms left). */
  private resetCheckpointClock() {
    const total = this.settings.matchSeconds * 1000;
    this.state.checkpointsLeftMs.clear();
    for (const s of this.settings.checkpointSeconds.slice(this.checkpointsDone)) this.state.checkpointsLeftMs.push(total - s * 1000);
    this.state.shelterCheckLeftMs = this.shelterChecked ? -1 : total - this.settings.shelterCheckSeconds * 1000;
  }

  /** Runs every checkpoint whose time has come: supplies, then shelter. */
  private runCheckpoints(playedMs: number) {
    const cps = this.settings.checkpointSeconds;
    while (true) {
      const supplyDue = this.checkpointsDone < cps.length && playedMs >= cps[this.checkpointsDone] * 1000;
      const shelterDue = !this.shelterChecked && playedMs >= this.settings.shelterCheckSeconds * 1000;
      if (!supplyDue && !shelterDue) break;
      // Handle whichever comes first; at the same moment, both together.
      const supplyAt = supplyDue ? cps[this.checkpointsDone] : Infinity;
      const shelterAt = shelterDue ? this.settings.shelterCheckSeconds : Infinity;
      const doSupply = supplyDue && supplyAt <= shelterAt;
      const doShelter = shelterDue && shelterAt <= supplyAt;
      const atSeconds = Math.min(supplyAt, shelterAt);
      if (doSupply) this.checkpointsDone++;
      if (doShelter) this.shelterChecked = true;
      const clockMs = this.settings.matchSeconds * 1000 - atSeconds * 1000;

      this.state.players.forEach((player: MatchPlayer, id: string) => {
        let usedSupply = false;
        let supplyLoss = 0;
        let shelterLoss = 0;
        if (doSupply) {
          if (player.supplies > 0) {
            player.supplies -= 1;
            usedSupply = true;
          } else {
            supplyLoss = Math.min(player.living, this.settings.supplyPenalty);
            player.living -= supplyLoss;
          }
        }
        if (doShelter && !player.hasShelter) {
          shelterLoss = Math.min(player.living, this.settings.shelterPenalty);
          player.living -= shelterLoss;
        }
        // A deduction that leaves (or finds) the player at 0 locks treasure.
        const deducted = (doSupply && !usedSupply) || (doShelter && !player.hasShelter);
        if (deducted && player.living === 0) player.treasureLocked = true;
        const msg: CheckpointMsg = {
          clock: clockText(clockMs),
          usedSupply,
          supplyLoss,
          shelterLoss,
          shelterOk: doShelter && player.hasShelter,
          living: player.living,
          treasureLocked: player.treasureLocked,
        };
        this.clients.getById(id)?.send("checkpoint", msg);
      });
      this.resetCheckpointClock();
    }
  }

  private tick() {
    if (this.state.phase !== "playing") return;
    const left = Math.max(0, this.endsAt - Date.now());
    this.state.remainingMs = left;
    this.runCheckpoints(this.settings.matchSeconds * 1000 - left);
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
    if (this.state.phase === "lobby") return client.send("denied", { message: "The match hasn't started yet." });
    if (this.state.phase !== "playing") return client.send("denied", { message: "The match is over." });
    const location = this.theme.map.locations.find((l) => l.id === msg?.locationId);
    if (!location) return;
    if (Math.hypot(player.x - location.x, player.y - location.y) > INTERACT_RADIUS + 40) {
      return client.send("denied", { message: "Walk closer to open this location." });
    }
    const done = player.progress.get(location.id) ?? 0;
    if (done >= LEVELS.length) return client.send("denied", { message: "You've answered every question here. Try another location." });
    if (location.type === "treasure" && player.treasureLocked) {
      return client.send("denied", { message: "Treasure is locked: your living points reached 0. Answer a food, water or shelter question to unlock it." });
    }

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
    p.open = { question, location, choices, correctIndex, msg: out };
    p.seen.add(question.id);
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
    // Any food, water or shelter answer unlocks treasure again.
    if (kind !== "treasure") player.treasureLocked = false;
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

function clockText(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
