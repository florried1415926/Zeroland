import { Room, matchMaker, type Client, type Deferred } from "colyseus";
import { schema, t, type SchemaType } from "@colyseus/schema";
import type { MapLocation } from "../../../shared/mapTypes.js";
import { INTERACT_RADIUS, PLAYER_SPEED, randomSpawn, reachableFrom, resolveCollisions } from "../../../shared/movement.js";
import type { AnswerMsg, CancelledMsg, CheckpointMsg, MoveMsg, OpenMsg, QuestionMsg, ResultMsg, WaveMsg } from "../../../shared/protocol.js";
import type { ResourceType } from "../../../shared/mapTypes.js";
import { checkMathAnswer, normalizeText } from "../answers.js";
import { getTheme } from "../worlds.js";
import { checkQuestions, effectiveQuestions } from "../teacherContent.js";
import { typeName, typeWord } from "../../../shared/mapTypes.js";
import { randomBytes, randomUUID } from "node:crypto";
import { LEVELS, loadTheme, type Question, type Theme } from "../content.js";
import { KEEP_MS, normalizeClassCode, resultsStore, type AttemptRecord, type Level, type PlayerRecord } from "../results.js";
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
  /** After a match: this player chose "Play again" and is waiting in the lobby while others may still watch the results */
  inLobby: t.boolean(),
}, "MatchPlayer");
export type MatchPlayer = SchemaType<typeof MatchPlayer>;

/** Treasure Rush: one resource on the ground. Its question stays on the server. */
export const Pickup = schema({
  type: t.string(),
  /** 0 fundamental, 1 medium, 2 hard */
  level: t.number(),
  x: t.number(),
  y: t.number(),
  /** The session id of the player answering it right now ("" = free) */
  holder: t.string(),
  holderName: t.string(),
  /** Collected: it fades away and can't be picked up again */
  taken: t.boolean(),
}, "Pickup");
export type Pickup = SchemaType<typeof Pickup>;

/** One line of the final leaderboard. */
export const FinalResult = schema({
  id: t.string(),
  name: t.string(),
  color: t.number(),
  living: t.number(),
  treasure: t.number(),
  total: t.number(),
  /** 1 = first; tied players share a rank and the next rank is skipped (1, 1, 3) */
  rank: t.number(),
  /** Podium step 1, 2 or 3 for the top three different totals (ties share a step); 0 = not on the podium */
  step: t.number(),
  /** For the "fact line" under a player's own result */
  correct: t.number(),
  hardCorrect: t.number(),
  /** Checkpoints where the player had no supply and lost living points */
  hungry: t.number(),
}, "FinalResult");
export type FinalResult = SchemaType<typeof FinalResult>;

export const MatchState = schema({
  code: t.string(),
  themeId: t.string(),
  themeName: t.string(),
  /** The class this room's results go to (its teacher sees them); "" = no class code */
  className: t.string(),
  phase: t.string(), // "lobby" | "playing" | "return" (after the warning) | "ceremony"
  hostId: t.string(),
  remainingMs: t.number(),
  /** Checkpoints still to come, as the countdown clock will show them (ms left) */
  checkpointsLeftMs: t.array("number"),
  /** When the shelter check comes, as ms left on the clock; -1 once it has happened */
  shelterCheckLeftMs: t.number(),
  /** Living points lost without a supply at a checkpoint, and without shelter at the shelter check */
  supplyPenalty: t.number(),
  shelterPenalty: t.number(),
  /** When everyone is teleported, as ms left on the clock (the return period runs from the warning until then) */
  teleportLeftMs: t.number(),
  /** Ceremony: "gather" | "third" | "second" | "first" | "results" */
  ceremonyStage: t.string(),
  results: t.array(FinalResult),
  players: t.map(MatchPlayer),
  /** Counts up each time a match starts, so pages know to start a fresh map */
  round: t.number(),
  /** "classic" (12 locations, 3 questions each) or "rush" (Treasure Rush: scattered resources, one question each, first come first served) */
  mode: t.string(),
  /** Treasure Rush: the resources on the ground, by id */
  pickups: t.map(Pickup),
  /** Treasure Rush: when the second wave drops, as ms left on the clock; -1 once it has dropped */
  waveLeftMs: t.number(),
}, "MatchState");
export type MatchState = SchemaType<typeof MatchState>;

/** What the server knows about a player that the page must not see. */
interface PrivateInfo {
  /** pickupId: Treasure Rush, the resource being answered */
  open: { question: Question; location: MapLocation; choices?: string[]; correctIndex?: number; msg: QuestionMsg; pickupId?: string } | null;
  /** Treasure Rush: resources this player has given up on (wrong answer, closed, or out of time): no second try */
  tried: Set<string>;
  /** location id → the question waiting there after a wrong answer */
  pending: Map<string, string>;
  seen: Set<string>;
  lastMoveAt: number;
  /** Counted for the fact line on the results screen */
  stats: { correct: number; hardCorrect: number; hungry: number };
  /** Every question answered this match, for the saved results */
  attempts: AttemptRecord[];
  /** The private link to this player's saved review, once the match is saved */
  reviewToken?: string;
}

const freshInfo = (): PrivateInfo => ({
  open: null, tried: new Set(), pending: new Map(), seen: new Set(), lastMoveAt: Date.now(),
  stats: { correct: 0, hardCorrect: 0, hungry: 0 },
  attempts: [],
});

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

/** Close code for a player still on the results when the host started the next match. */
export const LEFT_BEHIND_CODE = 4101;

const REWARD_KIND = { food: "supply", water: "supply", shelter: "shelter", treasure: "treasure" } as const;

export const MAX_PLAYERS = 40;

/** Treasure Rush: how long one player may hold a resource before it drops back for the others */
export const RUSH_HOLD_SECONDS = 120;
/** Treasure Rush: resources keep this far apart, and this far from the gathering place's edge */
const RUSH_SPACING = 140;
const RUSH_PLAYGROUND_GAP = 90;

export class MatchRoom extends Room<{ state: MatchState }> {
  maxClients = MAX_PLAYERS;
  private theme!: Theme;
  private settings: GameSettings = DEFAULT_SETTINGS;
  private endsAt = 0;
  /** When the current match started (ms) */
  private startedAt = 0;
  /** The class code's teacher ("" = no class code) */
  private teacherUid = "";
  private classCode = "";
  private classNameText = "";
  private joinCounter = 0;
  private priv = new Map<string, PrivateInfo>();
  /** session id → the held place of a player whose connection dropped */
  private held = new Map<string, Deferred<Client>>();
  private checkpointsDone = 0;
  private shelterChecked = false;
  private stageQueue: string[] = [];
  private stageEndsAt = 0;
  /** Treasure Rush: each resource's question, and when its holder opened it */
  private rushQuestions = new Map<string, Question>();
  private holdStart = new Map<string, number>();
  private holdLimitMs = RUSH_HOLD_SECONDS * 1000;
  private waveDropped = false;
  /** Treasure Rush: players whose question was given up when their connection dropped (told when they're back) */
  private droppedHold = new Set<string>();
  private reachable: ((p: { x: number; y: number }) => boolean) | null = null;

  async onCreate(options: { themeId?: string; classCode?: string; mode?: string; testMatchSeconds?: number; testSettings?: Partial<GameSettings>; testHoldSeconds?: number }) {
    // An optional class code from the student creating the room: the results go to that class's teacher.
    const rawClass = String(options?.classCode ?? "").trim();
    if (rawClass) {
      const code = normalizeClassCode(rawClass);
      const found = code ? await (await resultsStore()).getClass(code) : null;
      if (!found) throw new Error(`CLASS_CODE: There's no class with the code ${rawClass.toUpperCase()}. Check it with your teacher, or leave it empty.`);
      this.teacherUid = found.teacherUid;
      this.classCode = found.code;
      this.classNameText = found.name;
    }
    // The world: built-in, or a teacher's (finished, and allowed for this class).
    const store = await resultsStore();
    const found = await getTheme(String(options?.themeId ?? "unit-circle"), (id) => store.getWorld(id));
    if (!found) throw new Error("WORLD: That world isn't available any more. Pick another one.");
    if (found.world) {
      const w = found.world;
      if (!w.ready) throw new Error(`WORLD: ${w.map.name} isn't finished yet. Its teacher can see what's missing on the teacher page.`);
      const mine = !!this.teacherUid && this.teacherUid === w.ownerUid;
      const added = !!this.teacherUid && w.visibility === "public" && !!(await store.getTeacher(this.teacherUid))?.addedWorlds?.includes(w.id);
      if (!mine && !added) throw new Error(`WORLD: To play ${w.map.name}, type the class code from your teacher.`);
    }
    this.theme = found.theme;
    // The class's teacher may have their own questions and settings for this world (checked when saved).
    if (this.teacherUid) {
      const own = await store.getContent(this.teacherUid, this.theme.map.id);
      const questions = effectiveQuestions(this.theme.questions, own);
      if (questions) {
        // If the world's originals changed since, the mix must still be a complete set; otherwise use the originals.
        const check = checkQuestions(questions, this.theme);
        if (!check.setErrors.length && !check.checks.some((c) => c.errors.length)) this.theme = { ...this.theme, questions: check.questions };
      }
      if (own?.settings) this.settings = { ...DEFAULT_SETTINGS, ...own.settings };
    }
    // Automated tests may shorten the match; never honoured in normal use.
    if (testMode() && options?.testMatchSeconds) this.settings = { ...this.settings, matchSeconds: options.testMatchSeconds };
    if (testMode() && options?.testSettings) this.settings = { ...this.settings, ...options.testSettings };
    if (testMode() && options?.testHoldSeconds) this.holdLimitMs = options.testHoldSeconds * 1000;

    this.roomId = await this.uniqueCode();
    this.setState(new MatchState());
    this.state.code = this.roomId;
    this.state.themeId = this.theme.map.id;
    this.state.themeName = this.theme.map.name;
    this.state.className = this.classNameText;
    this.state.phase = "lobby";
    this.state.hostId = "";
    this.state.remainingMs = this.settings.matchSeconds * 1000;
    this.state.supplyPenalty = this.settings.supplyPenalty;
    this.state.shelterPenalty = this.settings.shelterPenalty;
    this.state.teleportLeftMs = (this.settings.matchSeconds - this.settings.teleportSeconds) * 1000;
    this.state.ceremonyStage = "";
    this.state.round = 0;
    this.state.mode = options?.mode === "rush" ? "rush" : "classic";
    this.resetCheckpointClock();

    this.clock.setInterval(() => this.tick(), 250);

    this.onMessage("start", (client) => this.onStart(client));
    this.onMessage("move", (client, msg: MoveMsg) => this.onMove(client, msg));
    // Tests only: put a player somewhere at once.
    if (testMode()) {
      this.onMessage("testTeleport", (client, msg: MoveMsg) => {
        const pl = this.state.players.get(client.sessionId);
        if (pl) { pl.x = msg.x; pl.y = msg.y; }
      });
    }
    this.onMessage("open", (client, msg: OpenMsg) => this.onOpen(client, msg));
    this.onMessage("answer", (client, msg: AnswerMsg) => this.onAnswer(client, msg));
    // Sent by the page after it reconnects: resend what it needs to carry on.
    this.onMessage("resume", (client) => this.onResume(client));
    // Host only: jump straight to the leaderboard.
    this.onMessage("skip", (client) => {
      if (client.sessionId === this.state.hostId && this.state.phase === "ceremony") this.showStage("results");
    });
    // Anyone, once the results are up: go back to the lobby on your own. Others keep watching the
    // results as long as they like; the host starts the next match from the lobby.
    this.onMessage("again", (client) => {
      const player = this.state.players.get(client.sessionId);
      if (player && this.state.phase === "ceremony" && this.state.ceremonyStage === "results") player.inLobby = true;
    });
    this.onMessage("close", (client) => {
      const p = this.priv.get(client.sessionId);
      if (!p) return;
      // Treasure Rush: closing a question gives the resource up (no coming back to it); it's free for others at once.
      if (p.open?.pickupId) this.giveUp(client.sessionId, "closed");
      p.open = null;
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
    // While the results are up, newcomers can join and wait in the lobby for the next match.
    const lobbyOpen = this.state.phase === "lobby" || this.state.phase === "ceremony";
    const heldId = this.state.phase === "lobby" ? null : this.heldPlaceFor(String(options?.name ?? ""));
    if (heldId) {
      this.takeOver(heldId, client);
      return;
    }
    // During a match, only someone whose place is being held can come back in, by typing the same name.
    if (!lobbyOpen) throw new Error("This match has already started.");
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
    player.inLobby = this.state.phase === "ceremony";
    if (testMode() && options?.testSpawn) {
      player.x = options.testSpawn.x;
      player.y = options.testSpawn.y;
    }
    this.state.players.set(client.sessionId, player);
    this.priv.set(client.sessionId, freshInfo());
    if (!this.state.hostId) this.state.hostId = client.sessionId;
  }

  /** The connection dropped without the player choosing to leave: hold their place. */
  onDrop(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return; // removed on purpose (left behind at the start of the next match): nothing to hold
    if (player) player.connected = false;
    // Treasure Rush: a resource held by someone whose connection dropped goes back on the ground.
    if (this.priv.get(client.sessionId)?.open?.pickupId) {
      this.giveUp(client.sessionId, "left");
      this.droppedHold.add(client.sessionId);
    }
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
    for (const key of ["name", "color", "joinOrder", "x", "y", "living", "treasure", "supplies", "hasShelter", "treasureLocked", "inLobby"] as const) {
      (player as any)[key] = (old as any)[key];
    }
    old.progress.forEach((v: number, k: string) => player.progress.set(k, v));
    player.connected = true;
    if (this.state.hostId === oldId) this.state.hostId = client.sessionId;
    // Their line in the results follows them to the new connection.
    this.state.results.forEach((r: FinalResult) => {
      if (r.id === oldId) r.id = client.sessionId;
    });
    const info = this.priv.get(oldId);
    this.priv.delete(oldId);
    this.state.players.delete(oldId);
    this.state.players.set(client.sessionId, player);
    this.priv.set(client.sessionId, info ?? freshInfo());
    this.priv.get(client.sessionId)!.lastMoveAt = Date.now();
    this.sendReview(client);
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
    this.sendReview(client);
    if (this.state.phase !== "lobby") client.send("position", { x: player.x, y: player.y });
    if (p.open && this.inPlay()) client.send("question", p.open.msg);
    if (this.droppedHold.delete(client.sessionId)) {
      const msg: CancelledMsg = { message: "Your connection dropped, so that one went back on the ground for the others." };
      client.send("cancelled", msg);
    }
  }

  /** The player left for good: chose to leave, or didn't come back in time. */
  onLeave(client: Client) {
    if (this.priv.get(client.sessionId)?.open?.pickupId) this.giveUp(client.sessionId, "left");
    this.droppedHold.delete(client.sessionId);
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
    // After a match the host starts the next one from the lobby, even while others still watch the results.
    const host = this.state.players.get(client.sessionId);
    const fromResults = this.state.phase === "ceremony" && !!host?.inLobby;
    if (this.state.phase !== "lobby" && !fromResults) return;
    if (client.sessionId !== this.state.hostId) return client.send("denied", { message: "Only the host can start the match." });
    if (fromResults) {
      // Players still looking at the results are not in the new match: they leave the room.
      for (const [id, p] of [...this.state.players.entries()] as [string, MatchPlayer][]) {
        if (p.inLobby || !p.connected) continue;
        this.state.players.delete(id);
        this.priv.delete(id);
        this.clients.getById(id)?.leave(LEFT_BEHIND_CODE);
      }
      this.newRound();
    }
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
    if (this.state.mode === "rush") this.dropFirstWave();
    this.state.phase = "playing";
    this.state.round += 1;
    this.startedAt = Date.now();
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
    this.state.waveLeftMs = this.state.mode === "rush" && !this.waveDropped ? Math.round(total / 2) : -1;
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
            const st = this.priv.get(id)?.stats;
            if (st) st.hungry += 1;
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

  /** Playing, including the return period after the warning. */
  private inPlay() {
    return this.state.phase === "playing" || this.state.phase === "return";
  }

  private tick() {
    if (this.state.phase === "ceremony") return this.ceremonyTick();
    if (!this.inPlay()) return;
    const left = Math.max(0, this.endsAt - Date.now());
    this.state.remainingMs = left;
    const played = this.settings.matchSeconds * 1000 - left;
    this.runCheckpoints(played);
    if (this.state.mode === "rush") this.rushTick(played);
    // The warning: head back to the gathering area; no new questions from now on.
    if (this.state.phase === "playing" && played >= this.settings.warningSeconds * 1000) this.state.phase = "return";
    if (played >= this.settings.teleportSeconds * 1000 || left === 0) this.finishMatch();
  }

  /** Teleport everyone to the gathering area, cancel unfinished questions, lock scores and start the ceremony. */
  private finishMatch() {
    for (const [id, p] of this.priv) {
      if (p.open) {
        // Still open when time ran out: listed as "not finished" in the student's review.
        const { question, location, choices, msg: open, pickupId } = p.open;
        if (pickupId) this.release(pickupId);
        p.attempts.push({
          n: p.attempts.length + 1, questionId: question.id, locationLabel: location.label, locationType: location.type,
          level: open.level as Level, kind: question.kind, text: question.text, code: question.code, choices,
          correct: null, reward: "", atSeconds: this.secondsIn(),
        });
        p.open = null;
        const msg: CancelledMsg = { message: "Time's up! That question was cancelled." };
        this.clients.getById(id)?.send("cancelled", msg);
      }
    }
    this.placeAroundGatheringArea();
    this.rankPlayers();
    void this.saveResults();
    this.state.phase = "ceremony";
    const steps = new Set(this.state.results.map((r: FinalResult) => r.step));
    this.stageQueue = [
      ...(steps.has(3) ? ["third"] : []),
      ...(steps.has(2) ? ["second"] : []),
      ...(steps.has(1) ? ["first"] : []),
      "results",
    ];
    this.state.ceremonyStage = "gather";
    this.stageEndsAt = Date.now() + this.settings.ceremonyGatherSeconds * 1000;
  }

  /** Two rings around the gathering area, in joining order. */
  private placeAroundGatheringArea() {
    const { x: cx, y: cy, r } = this.theme.map.playground;
    const players = [...this.state.players.values()].sort((a: MatchPlayer, b: MatchPlayer) => a.joinOrder - b.joinOrder) as MatchPlayer[];
    const inner = players.slice(0, 16);
    const outer = players.slice(16);
    const ring = (list: MatchPlayer[], radius: number, turn: number) =>
      list.forEach((p, i) => {
        const a = turn + (i / list.length) * Math.PI * 2;
        const pos = resolveCollisions({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius }, this.theme.map);
        p.x = pos.x;
        p.y = pos.y;
      });
    ring(inner, r + 35, -Math.PI / 2);
    ring(outer, r + 95, -Math.PI / 2 + Math.PI / Math.max(1, outer.length));
  }

  /** Final ranking by living + treasure. Ties share a rank (1, 1, 3) and a podium step. */
  private rankPlayers() {
    const rows: { id: string; p: MatchPlayer; total: number }[] = [];
    this.state.players.forEach((p: MatchPlayer, id: string) => rows.push({ id, p, total: p.living + p.treasure }));
    rows.sort((a, b) => b.total - a.total || a.p.joinOrder - b.p.joinOrder);
    const distinct = [...new Set(rows.map((r) => r.total))];
    this.state.results.clear();
    rows.forEach((row) => {
      const r = new FinalResult();
      r.id = row.id;
      r.name = row.p.name;
      r.color = row.p.color;
      r.living = row.p.living;
      r.treasure = row.p.treasure;
      r.total = row.total;
      r.rank = rows.findIndex((x) => x.total === row.total) + 1;
      const group = distinct.indexOf(row.total) + 1;
      r.step = group <= 3 ? group : 0;
      const st = this.priv.get(row.id)?.stats;
      r.correct = st?.correct ?? 0;
      r.hardCorrect = st?.hardCorrect ?? 0;
      r.hungry = st?.hungry ?? 0;
      this.state.results.push(r);
    });
  }

  private ceremonyTick() {
    if (this.state.ceremonyStage === "results" || Date.now() < this.stageEndsAt) return;
    const next = this.stageQueue.shift() ?? "results";
    this.showStage(next);
  }

  /** Moves to a ceremony stage; the players on that podium step walk up to it. */
  private showStage(stage: string) {
    if (stage === "results") {
      // Skipping ahead: everyone still waiting for their podium step goes there now.
      for (const s of ["third", "second", "first"]) this.walkToPodium(s);
      this.stageQueue = [];
    } else {
      this.walkToPodium(stage);
    }
    this.state.ceremonyStage = stage;
    this.stageEndsAt = Date.now() + this.settings.ceremonyRevealSeconds * 1000;
  }

  private walkToPodium(stage: string) {
    const step = stage === "first" ? 1 : stage === "second" ? 2 : stage === "third" ? 3 : 0;
    if (!step) return;
    const spot = this.theme.map.podium[stage as "first" | "second" | "third"];
    const onStep = this.state.results.filter((r: FinalResult) => r.step === step);
    onStep.forEach((r: FinalResult, i: number) => {
      const p = this.state.players.get(r.id);
      if (!p) return;
      // Tied players stand side by side, every other one a little in front, so names don't overlap.
      p.x = spot.x + (i - (onStep.length - 1) / 2) * 62;
      p.y = spot.y + (i % 2) * 26;
    });
  }

  private secondsIn() {
    return Math.round((Date.now() - this.startedAt) / 1000);
  }

  /** Saves the match for the teacher page, and gives each player the private link to their own review. */
  private async saveResults() {
    const levels = (list: AttemptRecord[]) => {
      const out = { fundamental: { attempted: 0, correct: 0 }, medium: { attempted: 0, correct: 0 }, hard: { attempted: 0, correct: 0 } };
      for (const a of list) {
        if (a.correct === null) continue;
        out[a.level].attempted += 1;
        if (a.correct) out[a.level].correct += 1;
      }
      return out;
    };
    const players: { token: string; record: PlayerRecord; id: string }[] = [];
    this.state.results.forEach((r: FinalResult) => {
      const p = this.priv.get(r.id);
      const attempts = p?.attempts ?? [];
      const token = randomBytes(18).toString("base64url");
      if (p) p.reviewToken = undefined;
      players.push({
        id: r.id, token,
        record: {
          name: r.name, color: r.color, rank: r.rank, step: r.step, living: r.living, treasure: r.treasure, total: r.total,
          hungry: r.hungry, levels: levels(attempts), attempts,
        },
      });
    });
    const endedAt = Date.now();
    const match = {
      id: randomUUID(),
      code: this.state.code,
      themeId: this.state.themeId,
      themeName: this.state.themeName,
      startedAt: this.startedAt,
      endedAt,
      expiresAt: endedAt + KEEP_MS,
      playerCount: players.length,
      top: players.slice(0, 3).map((x) => ({ name: x.record.name, rank: x.record.rank, total: x.record.total })),
      teacherUid: this.teacherUid,
      classCode: this.classCode,
      className: this.classNameText,
      typeNames: this.theme.map.names && Object.keys(this.theme.map.names).length ? { ...this.theme.map.names } : undefined,
      mode: this.state.mode === "rush" ? ("rush" as const) : undefined,
    };
    const round = this.state.round;
    try {
      const store = await resultsStore();
      await store.saveMatch(match, players);
    } catch (e) {
      console.error("Saving the match results failed:", e);
      return;
    }
    // A new match may have started meanwhile (the host was quick): don't mix up the links.
    if (this.state.round !== round) return;
    for (const x of players) {
      // The player may have reconnected under a new id: find them by their result line.
      const id = this.state.results.find((r: FinalResult) => r.name === x.record.name)?.id ?? x.id;
      const info = this.priv.get(id);
      if (!info) continue;
      info.reviewToken = x.token;
      const client = this.clients.getById(id);
      if (client) this.sendReview(client);
    }
  }

  private sendReview(client: Client) {
    const token = this.priv.get(client.sessionId)?.reviewToken;
    if (token && this.state.phase === "ceremony") client.send("review", { token });
  }

  /** Back to the lobby with the same players, for another match. */
  private newRound() {
    // Players who are still away don't carry over.
    for (const [id, place] of [...this.held]) {
      this.held.delete(id);
      this.state.players.delete(id);
      this.priv.delete(id);
      place.reject();
    }
    this.state.players.forEach((p: MatchPlayer, id: string) => {
      p.living = this.settings.startingLiving;
      p.treasure = 0;
      p.supplies = 0;
      p.hasShelter = false;
      p.treasureLocked = false;
      p.progress.clear();
      p.inLobby = false;
      p.x = 0;
      p.y = 0;
      this.priv.set(id, freshInfo());
    });
    this.checkpointsDone = 0;
    this.shelterChecked = false;
    this.state.pickups.clear();
    this.rushQuestions.clear();
    this.holdStart.clear();
    this.waveDropped = false;
    this.resetCheckpointClock();
    this.state.results.clear();
    this.state.ceremonyStage = "";
    this.state.remainingMs = this.settings.matchSeconds * 1000;
    this.state.phase = "lobby";
  }

  private onMove(client: Client, msg: MoveMsg) {
    const player = this.state.players.get(client.sessionId);
    const p = this.priv.get(client.sessionId);
    if (!player || !p || !this.inPlay() || p.open) return;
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
    if (this.state.phase === "return") {
      return client.send("denied", { message: `No new questions now: head back to the ${this.theme.map.playground.name}!` });
    }
    if (this.state.phase !== "playing") return client.send("denied", { message: "The match is over." });
    if (this.state.mode === "rush") return this.openPickup(client, player, p, String(msg?.locationId ?? ""));
    const location = this.theme.map.locations.find((l) => l.id === msg?.locationId);
    if (!location) return;
    if (Math.hypot(player.x - location.x, player.y - location.y) > INTERACT_RADIUS + 40) {
      return client.send("denied", { message: "Walk closer to open this location." });
    }
    const done = player.progress.get(location.id) ?? 0;
    if (done >= LEVELS.length) return client.send("denied", { message: "You've answered every question here. Try another location." });
    if (location.type === "treasure" && player.treasureLocked) {
      const map = this.theme.map;
      return client.send("denied", {
        message: `${typeName(map, "treasure")} is locked: your living points reached 0. Answer a ${typeWord(map, "food")}, ${typeWord(map, "water")} or ${typeWord(map, "shelter")} question to unlock it.`,
      });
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
      code: question.code,
      figure: question.figure,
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
    // A question opened before the warning can still be answered until the teleport.
    if (!this.inPlay()) {
      p.open = null;
      return;
    }
    const { question, location, correctIndex } = p.open;

    let correct: boolean;
    if (question.kind === "choice") {
      if (!Number.isInteger(msg?.choice)) return;
      correct = msg.choice === correctIndex;
    } else if (question.kind === "text") {
      const typed = String(msg?.text ?? "").slice(0, 200);
      if (!typed.trim()) return client.send("invalid", { message: "Type an answer first." });
      correct = normalizeText(typed) === normalizeText(question.answer);
    } else {
      const res = checkMathAnswer(String(msg?.text ?? "").slice(0, 80), question.answer);
      if (!res.ok) return client.send("invalid", { message: res.message });
      correct = res.correct;
    }

    const pickupId = p.open.pickupId;
    const pickup = pickupId ? this.state.pickups.get(pickupId) : undefined;
    // Treasure Rush: each resource is one question at its own level; classic: the next of the location's three.
    const done = pickup ? pickup.level : (player.progress.get(location.id) ?? 0);
    const given = question.kind === "choice" ? (p.open.choices?.[msg.choice!] ?? "") : String(msg?.text ?? "").trim().slice(0, 80);
    const shown = p.open.choices;
    p.open = null;
    p.attempts.push({
      n: p.attempts.length + 1, questionId: question.id, locationLabel: location.label, locationType: location.type,
      level: LEVELS[done] as Level, kind: question.kind, text: question.text, code: question.code, choices: shown, given, correct,
      reward: correct ? this.rewardText(location, done) : "",
      // For multiple choice the first listed option is the right one (that's how the bank stores it).
      correctAnswer: question.kind === "choice" && question.choices ? question.choices[0] : question.answer,
      explanation: question.explanation, atSeconds: this.secondsIn(),
    });
    let result: ResultMsg;
    if (pickup && pickupId) {
      if (correct) {
        const reward = this.rewardText(location, done);
        this.award(player, location, done);
        p.stats.correct += 1;
        if (LEVELS[done] === "hard") p.stats.hardCorrect += 1;
        pickup.taken = true;
        this.release(pickupId);
        result = { correct: true, reward, locationDone: false, note: "It's yours! This one is gone from the map." };
      } else {
        this.release(pickupId);
        p.tried.add(pickupId);
        result = {
          correct: false, correctAnswer: question.answer, explanation: question.explanation, locationDone: false,
          note: "It's back on the ground for the others. Find another one!",
        };
      }
      return client.send("result", result);
    }
    if (correct) {
      const reward = this.rewardText(location, done);
      this.award(player, location, done);
      p.stats.correct += 1;
      if (LEVELS[done] === "hard") p.stats.hardCorrect += 1;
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

  // ---------------- Treasure Rush ----------------

  /** The world's 36 location questions, each one resource at a random reachable spot. */
  private dropFirstWave() {
    this.state.pickups.clear();
    this.rushQuestions.clear();
    this.holdStart.clear();
    this.waveDropped = false;
    this.reachable ??= reachableFrom(this.theme.map);
    const typeAt = new Map(this.theme.map.locations.map((l) => [l.id, l.type] as const));
    const items = this.theme.questions
      .filter((q) => typeAt.has(q.slot))
      .map((q) => ({ q, type: typeAt.get(q.slot)! }));
    this.scatter(items, "a");
    this.resetCheckpointClock();
  }

  /** Halfway: the backup questions drop as new resources (food, water and shelter taking turns; treasure stays treasure). */
  private dropSecondWave() {
    this.waveDropped = true;
    const items: { q: Question; type: ResourceType }[] = [];
    const living: ResourceType[] = ["food", "water", "shelter"];
    for (const level of LEVELS) {
      this.theme.questions
        .filter((q) => q.slot === "backup-living" && q.level === level)
        .forEach((q, i) => items.push({ q, type: living[i % 3] }));
      this.theme.questions.filter((q) => q.slot === "backup-treasure" && q.level === level).forEach((q) => items.push({ q, type: "treasure" }));
    }
    this.scatter(items, "b");
    this.resetCheckpointClock();
    const msg: WaveMsg = { count: items.length };
    this.broadcast("wave", msg);
  }

  /** Puts resources on open, reachable ground: apart from each other, away from the gathering place and from players. */
  private scatter(items: { q: Question; type: ResourceType }[], prefix: string) {
    const map = this.theme.map;
    const taken: { x: number; y: number }[] = [];
    this.state.pickups.forEach((pk: Pickup) => { if (!pk.taken) taken.push({ x: pk.x, y: pk.y }); });
    const people: { x: number; y: number }[] = [];
    this.state.players.forEach((pl: MatchPlayer) => people.push({ x: pl.x, y: pl.y }));
    shuffle(items).forEach(({ q, type }, i) => {
      let spot = randomSpawn(map);
      for (let tries = 0, gap = RUSH_SPACING; tries < 400; tries++) {
        if (tries % 100 === 99) gap *= 0.75; // a crowded map: allow them a little closer
        const ok =
          this.reachable!(spot) &&
          Math.hypot(spot.x - map.playground.x, spot.y - map.playground.y) > map.playground.r + RUSH_PLAYGROUND_GAP &&
          taken.every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) >= gap) &&
          people.every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) >= 160);
        if (ok) break;
        spot = randomSpawn(map);
      }
      taken.push(spot);
      const id = `${prefix}${i + 1}`;
      const pk = new Pickup();
      pk.type = type;
      pk.level = Math.max(0, LEVELS.indexOf(q.level));
      pk.x = Math.round(spot.x);
      pk.y = Math.round(spot.y);
      pk.holder = "";
      pk.holderName = "";
      pk.taken = false;
      this.state.pickups.set(id, pk);
      this.rushQuestions.set(id, q);
    });
  }

  private rushTick(playedMs: number) {
    if (!this.waveDropped && this.state.phase === "playing" && playedMs >= (this.settings.matchSeconds * 1000) / 2) this.dropSecondWave();
    // Out of time on a resource: it drops back for the others, and this player can't try it again.
    const now = Date.now();
    for (const [id, since] of [...this.holdStart]) {
      if (now - since < this.holdLimitMs) continue;
      const holder = this.state.pickups.get(id)?.holder;
      if (holder) {
        this.giveUp(holder, "time");
        const msg: CancelledMsg = { message: `Time's up for that one (${Math.round(this.holdLimitMs / 1000)} seconds). It's back on the ground for the others.` };
        this.clients.getById(holder)?.send("cancelled", msg);
      } else {
        this.release(id);
      }
    }
  }

  private openPickup(client: Client, player: MatchPlayer, p: PrivateInfo, id: string) {
    if (p.open) return;
    const pk = this.state.pickups.get(id);
    const question = this.rushQuestions.get(id);
    if (!pk || !question || pk.taken) return client.send("denied", { message: "Someone already collected that one." });
    if (Math.hypot(player.x - pk.x, player.y - pk.y) > INTERACT_RADIUS + 40) return client.send("denied", { message: "Walk closer to pick this one up." });
    if (p.tried.has(id)) return client.send("denied", { message: "You've already tried this one. Find another!" });
    if (pk.holder && pk.holder !== client.sessionId) return client.send("denied", { message: `${pk.holderName} is answering this one right now.` });
    const map = this.theme.map;
    if (pk.type === "treasure" && player.treasureLocked) {
      return client.send("denied", {
        message: `${typeName(map, "treasure")} is locked: your living points reached 0. Answer a ${typeWord(map, "food")}, ${typeWord(map, "water")} or ${typeWord(map, "shelter")} question to unlock it.`,
      });
    }
    const type = pk.type as ResourceType;
    const location: MapLocation = { id, type, label: typeName(map, type), x: pk.x, y: pk.y };
    let choices: string[] | undefined;
    let correctIndex: number | undefined;
    if (question.kind === "choice" && question.choices) {
      const order = shuffle(question.choices.map((_, i) => i));
      choices = order.map((i) => question.choices![i]);
      correctIndex = order.indexOf(0);
    }
    const out: QuestionMsg = {
      locationId: id,
      locationLabel: "",
      type,
      level: LEVELS[pk.level],
      kind: question.kind,
      text: question.text,
      code: question.code,
      figure: question.figure,
      choices,
      reward: this.rewardText(location, pk.level),
      isRetry: false,
      holdSeconds: Math.round(this.holdLimitMs / 1000),
    };
    pk.holder = client.sessionId;
    pk.holderName = player.name;
    this.holdStart.set(id, Date.now());
    p.open = { question, location, choices, correctIndex, msg: out, pickupId: id };
    p.seen.add(question.id);
    client.send("question", out);
  }

  /** The resource is free again for anyone who hasn't tried it. */
  private release(id: string) {
    const pk = this.state.pickups.get(id);
    if (pk) {
      pk.holder = "";
      pk.holderName = "";
    }
    this.holdStart.delete(id);
  }

  /** A player lets go of the resource they hold (closed it, ran out of time or left): no second try, and it's free for others. */
  private giveUp(sessionId: string, why: "closed" | "time" | "left") {
    const p = this.priv.get(sessionId);
    const open = p?.open;
    if (!p || !open?.pickupId) return;
    this.release(open.pickupId);
    p.tried.add(open.pickupId);
    // In the student's review this shows as "not finished".
    p.attempts.push({
      n: p.attempts.length + 1, questionId: open.question.id, locationLabel: open.location.label, locationType: open.location.type,
      level: open.msg.level as Level, kind: open.question.kind, text: open.question.text, code: open.question.code, choices: open.choices,
      correct: null, reward: "", atSeconds: this.secondsIn(),
    });
    p.open = null;
    void why;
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
    if (kind === "shelter" && (levelIndex === 0 || this.state.mode === "rush")) player.hasShelter = true; // Treasure Rush: any shelter counts
    // Any food, water or shelter answer unlocks treasure again.
    if (kind !== "treasure") player.treasureLocked = false;
  }

  private rewardText(location: MapLocation, levelIndex: number): string {
    const kind = REWARD_KIND[location.type];
    const pts = this.settings.points[kind][levelIndex];
    const parts: string[] = [];
    if (pts > 0) parts.push(`+${pts} ${kind === "treasure" ? typeWord(this.theme.map, "treasure") : "living"}`);
    if (kind === "supply") parts.push(`+${this.settings.suppliesPerQuestion} supply`);
    if (kind === "shelter" && (levelIndex === 0 || this.state.mode === "rush")) parts.push(`${typeWord(this.theme.map, "shelter")} for the whole game`);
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
