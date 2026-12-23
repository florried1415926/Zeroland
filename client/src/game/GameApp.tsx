import { useCallback, useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { Client, type Room } from "@colyseus/sdk";
import { typeIcon, typeName, typeWord, type MapData } from "../../../shared/mapTypes";
import type { CancelledMsg, CheckpointMsg, DeniedMsg, InvalidMsg, PositionMsg, QuestionMsg, ResultMsg, WaveMsg } from "../../../shared/protocol";
import unitCircleMap from "../../../shared/maps/unit-circle.json";
import oopsLoopsMap from "../../../shared/maps/oops-loops.json";
import rightAngleMap from "../../../shared/maps/right-angle.json";
import { SERVER_URL } from "../net";
import { WorldScene, type OtherPlayer, type PickupView } from "./WorldScene";
import QuestionModal from "./QuestionModal";
import { correctSound, isMuted, onMuteChange, playSound, setMuted, unlockSounds } from "./sounds";
import { cheerFor, factFor, joinNames } from "./cheer";
import { rememberReview, reviewUrl, savedReviews } from "../results/reviewLinks";
import "@fontsource/archivo-black/latin-400.css";
import "./GameApp.css";

/** Matches LEFT_BEHIND_CODE on the server: still on the results when the host started the next match. */
const LEFT_BEHIND_CODE = 4101;

// The worlds students can pick from. (From Milestone 10 the teacher's themes will be listed here.)
/** Maps by world id: built-in ones come with the page, teachers' worlds are fetched from the server. */
const maps = new Map<string, MapData>([
  ["unit-circle", unitCircleMap as MapData],
  ["oops-loops", oopsLoopsMap as MapData],
  ["right-angle", rightAngleMap as MapData],
]);
const DEFAULT_MAP = unitCircleMap as MapData;
const mapOf = (id: string) => maps.get(id) ?? null;
async function loadMap(id: string): Promise<MapData | null> {
  const known = maps.get(id);
  if (known) return known;
  try {
    const res = await fetch(`/api/worlds/${encodeURIComponent(id)}/map`);
    if (!res.ok) return null;
    const { map } = (await res.json()) as { map: MapData };
    maps.set(id, map);
    return map;
  } catch {
    return null;
  }
}
interface WorldChoice {
  id: string;
  name: string;
  owner?: string;
  /** The world's picture, shown behind the start screen */
  background?: string;
  description?: string;
  accent?: string;
  startView?: { size: string; position: string };
}
const builtIn = (m: MapData): WorldChoice => ({ id: m.id, name: m.name, background: m.background, description: m.description, accent: m.accent, startView: m.startView });
const BUILT_IN: WorldChoice[] = [builtIn(unitCircleMap as MapData), builtIn(oopsLoopsMap as MapData), builtIn(rightAngleMap as MapData)];

/** The start screen's backdrop: the picked world's own picture, fading in when the pick changes. */
function WorldBackdrop({ background, dim, view }: { background?: string; dim?: boolean; view?: { size: string; position: string } }) {
  return (
    <>
      {/* A world can frame its picture differently (e.g. zoomed out a little); a soft copy fills any edge left uncovered. */}
      {background && view && <div className="start-backdrop start-backdrop-soft" key={`s-${background}`} style={{ backgroundImage: `url("${background}")` }} />}
      {background && (
        <div
          className="start-backdrop"
          key={background}
          style={{ backgroundImage: `url("${background}")`, ...(view ? { backgroundSize: view.size, backgroundPosition: view.position } : {}) }}
        />
      )}
      <div className={`start-shade ${dim ? "start-shade-dim" : ""}`} />
    </>
  );
}
/** The map of the room's world (Unit Circle World until a teacher's map has arrived). */
const mapFor = (view: View) => mapOf(view.themeId) ?? DEFAULT_MAP;
const words = (map: MapData) => ({
  food: typeWord(map, "food"),
  water: typeWord(map, "water"),
  shelter: typeWord(map, "shelter"),
  treasure: typeWord(map, "treasure"),
  Treasure: typeName(map, "treasure"),
  Shelter: typeName(map, "shelter"),
});

interface LobbyPlayer {
  id: string;
  name: string;
  color: number;
  joinOrder: number;
  connected: boolean;
  /** After a match: pressed "Play again" and is waiting in the lobby */
  inLobby: boolean;
  /** Living + treasure, for the live top 3 */
  total: number;
}

// The page remembers the current match so a student who reloads or reopens the tab
// goes straight back in. It's forgotten when they leave on purpose.
const SESSION_KEY = "zeroland-session";
const SESSION_MAX_AGE_MS = 3 * 60 * 60 * 1000;

// The rejoin pass changes after every reconnect, and the library swaps in the new one a
// moment after reporting the reconnect, so the page re-saves whenever it changes.
// Each tab keeps its own copy (sessionStorage, survives a reload); the shared copy
// (localStorage) is for a closed-and-reopened tab.
let lastSavedToken = "";

interface Saved {
  token: string;
  code: string;
  savedAt: number;
}

function saveSession(room: Room) {
  if (!room.reconnectionToken) return;
  lastSavedToken = room.reconnectionToken;
  const data = JSON.stringify({ token: room.reconnectionToken, code: room.roomId, savedAt: Date.now() });
  try {
    sessionStorage.setItem(SESSION_KEY, data);
    localStorage.setItem(SESSION_KEY, data);
  } catch {
    /* private browsing: rejoining after a reload won't work; rejoining with code and name will */
  }
}
function forgetSession() {
  lastSavedToken = "";
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
function savedSession(): Saved | null {
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      const s = JSON.parse(store().getItem(SESSION_KEY) ?? "null");
      if (s?.token && Date.now() - s.savedAt < SESSION_MAX_AGE_MS) return s;
    } catch {
      /* ignore */
    }
  }
  return null;
}

interface FinalRow {
  id: string;
  name: string;
  color: number;
  living: number;
  treasure: number;
  total: number;
  rank: number;
  step: number;
  correct: number;
  hardCorrect: number;
  hungry: number;
}

interface View {
  code: string;
  themeId: string;
  themeName: string;
  /** The class this room's results go to; "" = none */
  className: string;
  phase: string;
  hostId: string;
  remainingMs: number;
  /** Checkpoints still to come, as the countdown clock will show them (ms left) */
  checkpointsLeftMs: number[];
  shelterCheckLeftMs: number;
  supplyPenalty: number;
  shelterPenalty: number;
  teleportLeftMs: number;
  ceremonyStage: string;
  results: FinalRow[];
  players: LobbyPlayer[];
  round: number;
  /** "classic" or "rush" (Treasure Rush) */
  mode: string;
  /** Treasure Rush: when the second wave drops, as ms left on the clock; -1 once it has */
  waveLeftMs: number;
  me: { living: number; treasure: number; supplies: number; hasShelter: boolean; treasureLocked: boolean; inLobby: boolean } | null;
}

/** The lobby screen shows before a match, and after one for players who pressed "Play again". */
const showsLobby = (v: View) => v.phase === "lobby" || (v.phase === "ceremony" && !!v.me?.inLobby);

/** Resolves once the server's first update, which holds this player, has arrived.
 *  On a real network it comes a moment after joining. */
function firstStateWithMe(room: Room, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const has = () => !!(room.state as any)?.players?.get?.(room.sessionId);
    if (has()) return resolve();
    const timer = window.setTimeout(() => reject(new Error("No game state from the server")), timeoutMs);
    room.onStateChange(() => {
      if (has()) {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });
}

function clock(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

function readView(room: Room): View {
  const s = room.state as any;
  const players: LobbyPlayer[] = [];
  s.players?.forEach((p: any, id: string) =>
    players.push({ id, name: p.name, color: p.color, joinOrder: p.joinOrder, connected: p.connected !== false, inLobby: !!p.inLobby, total: (p.living ?? 0) + (p.treasure ?? 0) }),
  );
  players.sort((a, b) => a.joinOrder - b.joinOrder);
  const me = s.players?.get(room.sessionId);
  return {
    code: s.code,
    themeId: s.themeId,
    themeName: s.themeName,
    className: s.className ?? "",
    phase: s.phase,
    hostId: s.hostId,
    remainingMs: s.remainingMs,
    checkpointsLeftMs: s.checkpointsLeftMs ? [...s.checkpointsLeftMs] : [],
    shelterCheckLeftMs: s.shelterCheckLeftMs ?? -1,
    supplyPenalty: s.supplyPenalty ?? 0,
    shelterPenalty: s.shelterPenalty ?? 0,
    teleportLeftMs: s.teleportLeftMs ?? 0,
    mode: s.mode === "rush" ? "rush" : "classic",
    waveLeftMs: s.waveLeftMs ?? -1,
    ceremonyStage: s.ceremonyStage ?? "",
    results: s.results
      ? [...s.results].map((r: any) => ({
          id: r.id, name: r.name, color: r.color, living: r.living, treasure: r.treasure, total: r.total, rank: r.rank, step: r.step,
          correct: r.correct ?? 0, hardCorrect: r.hardCorrect ?? 0, hungry: r.hungry ?? 0,
        }))
      : [],
    players,
    round: s.round ?? 0,
    me: me
      ? { living: me.living, treasure: me.treasure, supplies: me.supplies, hasShelter: me.hasShelter, treasureLocked: !!me.treasureLocked, inLobby: !!me.inLobby }
      : null,
  };
}

export default function GameApp() {
  const [screen, setScreen] = useState<"home" | "connecting" | "room">(() => (savedSession() ? "connecting" : "home"));
  const [connection, setConnection] = useState<"ok" | "reconnecting" | "lost">("ok");
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("zeroland-name") ?? "";
    } catch {
      return "";
    }
  });
  const [themeId, setThemeId] = useState("unit-circle");
  /** The rules for a new room: classic, or Treasure Rush */
  const [mode, setMode] = useState<"classic" | "rush">("classic");
  /** Treasure Rush: resources this player has given up on this match (no second try) */
  const triedRef = useRef(new Set<string>());
  /** Worlds a new room can use: built-in ones, plus the class code's teacher's worlds */
  const [worlds, setWorlds] = useState<WorldChoice[]>(BUILT_IN);
  const [classFound, setClassFound] = useState<string | null | undefined>(undefined);
  /** Counts up when a teacher's map arrives, so the game can start with it */
  const [mapsLoaded, setMapsLoaded] = useState(0);
  const [code, setCode] = useState("");
  /** Optional: the teacher's class code, so the results go to them. Remembered on this computer. */
  const [classCode, setClassCode] = useState(() => {
    try {
      return localStorage.getItem("zeroland-class-code") ?? "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [question, setQuestion] = useState<QuestionMsg | null>(null);
  const [result, setResult] = useState<ResultMsg | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [checkpoint, setCheckpoint] = useState<CheckpointMsg | null>(null);
  /** The private link to this player's saved answers for the match that just ended */
  const [reviewToken, setReviewToken] = useState<string | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  /** The match the current map belongs to */
  const gameRoundRef = useRef(0);
  const questionOpen = useRef(false);
  /** Treasure Rush: the resource whose question is open */
  const openPickup = useRef<string | null>(null);
  const questionType = useRef<QuestionMsg["type"] | null>(null);
  const ceremonyStage = useRef("");

  // Browsers allow sound only after a click or key press.
  useEffect(() => {
    window.addEventListener("pointerdown", unlockSounds);
    window.addEventListener("keydown", unlockSounds);
    return () => {
      window.removeEventListener("pointerdown", unlockSounds);
      window.removeEventListener("keydown", unlockSounds);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2500);
  }, []);

  function rememberName(n: string) {
    try {
      localStorage.setItem("zeroland-name", n);
    } catch {
      /* private browsing: fine */
    }
  }

  async function enter(how: "create" | "join") {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return setError("Type your name first.");
    const roomCode = code.trim().toUpperCase();
    if (how === "join" && !/^[A-Z]{5}$/.test(roomCode)) return setError("A room code is 5 letters, like KHPWA.");
    rememberName(trimmed);
    setScreen("connecting");
    setError(null);
    let room: Room | null = null;
    try {
      const client = new Client(SERVER_URL);
      // ?fast (for automated tests) asks for a short match; the server ignores it outside test mode.
      const params = new URLSearchParams(window.location.search);
      const fast = params.has("fast2")
        ? { testSettings: { matchSeconds: 120, checkpointSeconds: [100, 105, 110], shelterCheckSeconds: 110, warningSeconds: 112, teleportSeconds: 116, ceremonyGatherSeconds: 3, ceremonyRevealSeconds: 4 } }
        : params.has("fast")
        ? {
            testSettings: {
              matchSeconds: 40, checkpointSeconds: [8, 16, 24], shelterCheckSeconds: 24,
              warningSeconds: 24, teleportSeconds: 34, ceremonyGatherSeconds: 3, ceremonyRevealSeconds: 4,
            },
          }
        : {};
      room =
        how === "create"
          ? await client.create("match", { name: trimmed, themeId, mode, classCode: classCode.trim(), ...fast })
          : await client.joinById(roomCode, { name: trimmed });
      roomRef.current = room;
      if (how === "create") {
        try {
          localStorage.setItem("zeroland-class-code", classCode.trim());
        } catch {
          // Storage blocked: they type it again next time
        }
      }
      wireRoom(room);
      await firstStateWithMe(room);
      saveSession(room);
      setView(readView(room));
      setScreen("room");
    } catch (e) {
      room?.leave();
      roomRef.current = null;
      const msg = String((e as Error)?.message ?? "");
      const classProblem = /(?:CLASS_CODE|WORLD): (.*)/.exec(msg)?.[1];
      if (how === "create" && classProblem) setError(classProblem);
      else if (how === "join" && /not found|invalid|no rooms|disposed/i.test(msg)) setError(`There's no room with the code ${roomCode}. Check the code with the person who made it. (If the game server restarted, older rooms are gone: make a new one.)`);
      else if (how === "join" && /locked|started|full/i.test(msg))
        setError("That match has already started. Players who were in it can get back in by typing exactly the same name they used.");
      else setError("Couldn't reach the game server. It may be waking up or restarting: try again in a minute.");
      setScreen("home");
    }
  }

  function wireRoom(room: Room) {
    // Test hook: with ?debug in the address, scripts can reach the room (e.g. to drop the connection).
    if (new URLSearchParams(window.location.search).has("debug")) (window as unknown as { zeroRoom: Room }).zeroRoom = room;
    room.onStateChange(() => {
      if (room.reconnectionToken && room.reconnectionToken !== lastSavedToken && roomRef.current === room) saveSession(room);
      const v = readView(room);
      setView(v);
      // Ceremony sounds, for the players of the match (not newcomers waiting in the lobby)
      if (v.ceremonyStage !== ceremonyStage.current) {
        ceremonyStage.current = v.ceremonyStage;
        const watching = v.phase === "ceremony" && !v.me?.inLobby;
        const sound = ({ gather: "drumroll", third: "reveal", second: "reveal", first: "winner" } as const)[v.ceremonyStage as "gather"];
        if (watching && sound) playSound(sound);
      }
      sceneRef.current?.refreshBanner();
      if (v.phase !== "ceremony") setReviewToken(null);
      if (v.phase === "ceremony") {
        questionOpen.current = false;
        setQuestion(null);
        setResult(null);
      }
      if (gameRef.current && (showsLobby(v) || v.round !== gameRoundRef.current)) {
        // Back to the lobby, or a new match started while this player was still on the results:
        // the map starts fresh for the new match.
        stopGame();
        questionOpen.current = false;
        setQuestion(null);
        setResult(null);
        setCheckpoint(null);
      }
    });
    room.onMessage("question", (q: QuestionMsg) => {
      questionOpen.current = true;
      openPickup.current = q.holdSeconds ? q.locationId : null;
      questionType.current = q.type;
      setQuestion(q);
      setResult(null);
      setInvalid(null);
      setWaiting(false);
      sceneRef.current?.setInputEnabled(false);
    });
    room.onMessage("result", (r: ResultMsg) => {
      if (!r.correct && openPickup.current) triedRef.current.add(openPickup.current);
      openPickup.current = null;
      if (r.correct && questionType.current) playSound(correctSound(questionType.current));
      else if (!r.correct) playSound("wrong");
      setResult(r);
      setWaiting(false);
    });
    room.onMessage("invalid", (m: InvalidMsg) => {
      setInvalid(m.message);
      setWaiting(false);
    });
    room.onMessage("denied", (m: DeniedMsg) => {
      setWaiting(false);
      showToast(m.message);
    });
    room.onMessage("position", (p: PositionMsg) => sceneRef.current?.setPlayerPosition(p.x, p.y));
    room.onMessage("review", (m: { token: string }) => {
      setReviewToken(m.token);
      const st = room.state as any;
      const me = st?.players?.get?.(room.sessionId);
      rememberReview({ token: m.token, name: me?.name ?? "", themeName: st?.themeName ?? "", code: st?.code ?? "", savedAt: Date.now() });
    });
    room.onMessage("cancelled", (m: CancelledMsg) => {
      if ((room.state as any).mode === "rush" && openPickup.current) triedRef.current.add(openPickup.current);
      openPickup.current = null;
      questionOpen.current = false;
      sceneRef.current?.setInputEnabled(true);
      setQuestion(null);
      setResult(null);
      showToast(m.message);
    });
    room.onMessage("wave", (m: WaveMsg) => showToast(`Second wave! ${m.count} new resources just dropped on the map.`));
    room.onMessage("checkpoint", (c: CheckpointMsg) => {
      playSound("checkpoint");
      setCheckpoint(c);
      sceneRef.current?.refreshBanner();
      window.setTimeout(() => setCheckpoint((cur) => (cur === c ? null : cur)), 6000);
    });

    // A dropped connection: keep retrying for a few minutes; the server holds the place.
    room.reconnection.maxRetries = 40;
    room.reconnection.maxDelay = 5000;
    room.reconnection.minUptime = 1000; // also retry if the drop comes soon after joining
    room.onDrop(() => {
      setConnection("reconnecting");
      sceneRef.current?.setInputEnabled(false);
    });
    room.onReconnect(() => {
      setConnection("ok");
      window.setTimeout(() => roomRef.current === room && saveSession(room), 500);
      if (!questionOpen.current) sceneRef.current?.setInputEnabled(true);
      room.send("resume");
    });
    room.onLeave((leaveCode) => {
      if (roomRef.current !== room) return; // a leave we asked for
      if (leaveCode === LEFT_BEHIND_CODE) {
        // Still on the results when the host started the next match: back to the start screen.
        const roomCode = (room.state as any)?.code ?? "";
        forgetSession();
        roomRef.current = null;
        stopGame();
        setView(null);
        setCode(roomCode);
        setError(
          `The host started a new match in room ${roomCode} while you were still looking at the results. ` +
            "You can join again with the same code once that match is over.",
        );
        setScreen("home");
        return;
      }
      // Any other leave we didn't ask for: the retries ran out.
      setConnection("lost");
    });
  }

  // Reopened or reloaded page: go straight back into the match.
  useEffect(() => {
    const saved = savedSession();
    if (!saved || roomRef.current) return;
    const token = saved.token;
    let cancelled = false;
    (async () => {
      try {
        const room = await new Client(SERVER_URL).reconnect(token);
        if (cancelled) return void room.leave(false);
        roomRef.current = room;
        wireRoom(room);
        await firstStateWithMe(room);
        saveSession(room);
        setView(readView(room));
        setScreen("room");
        room.send("resume");
      } catch (e) {
        if (cancelled) return;
        forgetSession();
        const msg = String((e as Error)?.message ?? "");
        setCode(saved.code ?? "");
        setError(
          /fetch failed|failed to fetch|network|load failed/i.test(msg)
            ? "Couldn't reach the game server to rejoin your match. It may be restarting: wait a minute, then click Join."
            : `Couldn't rejoin automatically. If match ${saved.code} is still running, click Join with the same name to get back in. Otherwise, create or join a new room.`,
        );
        setScreen("home");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playing = screen === "room" && !!view && !showsLobby(view);
  const round = view?.round ?? 0;

  // Start Phaser when the match starts, at the spot the server chose.
  useEffect(() => {
    if (!playing || !roomRef.current || gameRef.current) return;
    const room = roomRef.current;
    const me = (room.state as any)?.players?.get?.(room.sessionId);
    if (!me) return;
    gameRoundRef.current = (room.state as any).round ?? 0;
    triedRef.current = new Set();
    openPickup.current = null;
    const map = mapOf((room.state as any).themeId);
    if (!map) {
      // A teacher's world: fetch its map first, then come back here.
      void loadMap((room.state as any).themeId).then((m) => m && setMapsLoaded((n) => n + 1));
      return;
    }
    const scene = new WorldScene({
      map,
      playerName: me.name,
      playerColor: me.color,
      start: { x: me.x, y: me.y },
      controller: {
        sendMove: (x, y) => room.send("move", { x, y }),
        requestOpen: (locationId) => room.send("open", { locationId }),
        progressAt: (locationId) => (room.state as any).players.get(room.sessionId)?.progress?.get(locationId) ?? 0,
        treasureLocked: () => !!(room.state as any).players.get(room.sessionId)?.treasureLocked,
        mode: () => ((room.state as any).mode === "rush" ? "rush" : "classic"),
        pickups: () => {
          const out: PickupView[] = [];
          (room.state as any).pickups?.forEach((p: any, id: string) =>
            out.push({ id, type: p.type, level: p.level, x: p.x, y: p.y, holder: p.holder, holderName: p.holderName, taken: p.taken, tried: triedRef.current.has(id) }),
          );
          return out;
        },
        mySessionId: () => room.sessionId,
        phase: () => (room.state as any).phase,
        myServerPos: () => {
          const p = (room.state as any).players.get(room.sessionId);
          return p ? { x: p.x, y: p.y } : null;
        },
        otherPlayers: () => {
          const out: OtherPlayer[] = [];
          const st = room.state as any;
          // At the ceremony, only the players of the match that just ended (not newcomers waiting in the lobby).
          const inMatch = st.phase === "ceremony" ? new Set([...st.results].map((r: any) => r.id)) : null;
          st.players.forEach((p: any, id: string) => {
            if (id !== room.sessionId && (!inMatch || inMatch.has(id))) out.push({ id, name: p.name, color: p.color, x: p.x, y: p.y, connected: p.connected !== false });
          });
          return out;
        },
      },
    });
    sceneRef.current = scene;
    gameRef.current = new Phaser.Game({
      type: Phaser.AUTO,
      parent: hostRef.current!,
      backgroundColor: "#7fbf68",
      scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
      scene,
    });
  }, [playing, round, mapsLoaded]);

  // The worlds the start screen offers: built-in, plus the class code's teacher's worlds (checked as it's typed).
  useEffect(() => {
    if (screen === "room") return;
    const compact = classCode.replace(/[\s-]/g, "");
    if (compact && compact.length !== 8) {
      setWorlds(BUILT_IN);
      setClassFound(undefined);
      return;
    }
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/worlds/available${compact ? `?classCode=${encodeURIComponent(compact)}` : ""}`);
        const out = (await res.json()) as { worlds: WorldChoice[]; className: string | null };
        if (stop) return;
        setWorlds(out.worlds?.length ? out.worlds : BUILT_IN);
        setClassFound(compact ? out.className : undefined);
      } catch {
        if (!stop) setWorlds(BUILT_IN);
      }
    }, 300);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [classCode, screen]);
  useEffect(() => {
    if (!worlds.some((w) => w.id === themeId)) setThemeId(worlds[0]?.id ?? "unit-circle");
  }, [worlds, themeId]);

  useEffect(
    () => () => {
      gameRef.current?.destroy(true);
      roomRef.current?.leave();
    },
    [],
  );

  /** Stops the map right away: the canvas leaves the page now, the engine shuts down on its next frame. */
  function stopGame() {
    const game = gameRef.current;
    gameRef.current = null;
    sceneRef.current = null;
    if (!game) return;
    game.canvas?.remove();
    try {
      game.destroy(true);
    } catch {
      // Already shutting down
    }
  }

  function leaveRoom() {
    forgetSession();
    const room = roomRef.current;
    roomRef.current = null;
    room?.leave();
    // Stop the map too, or it keeps drawing over the start screen.
    stopGame();
    setView(null);
    setScreen("home");
  }

  function closeQuestion() {
    if (openPickup.current) triedRef.current.add(openPickup.current); // Treasure Rush: closing gives it up
    openPickup.current = null;
    questionOpen.current = false;
    roomRef.current?.send("close");
    setQuestion(null);
    setResult(null);
    setInvalid(null);
    sceneRef.current?.setInputEnabled(true);
  }

  function nextQuestion() {
    if (!question) return;
    setWaiting(true);
    roomRef.current?.send("open", { locationId: question.locationId });
  }

  // ---------- Home: name, world, create or join ----------
  if (screen !== "room" || !view) {
    const busy = screen === "connecting";
    const picked = worlds.find((w) => w.id === themeId) ?? worlds[0];
    const about = picked?.description || (picked?.owner ? `A world by ${picked.owner}.` : "");
    return (
      <div className="start start-world" key="start">
        <WorldBackdrop background={picked?.background} view={picked?.startView} />
        <div className="start-card">
          <div className="start-brand">
            <img src="/icons/treasure.svg" alt="" width={48} height={48} />
            <h1>Zeroland</h1>
          </div>
          <label className="start-label" htmlFor="name">
            Your name
          </label>
          <input
            id="name"
            className="start-input"
            value={name}
            maxLength={20}
            autoFocus
            placeholder="e.g. Alex"
            onChange={(e) => setName(e.target.value)}
          />

          <div className="start-section">
            <div className="start-section-title">Make a new room</div>
            <label className="start-label" htmlFor="world">
              World
            </label>
            <select id="world" className="start-input world-select" value={themeId} onChange={(e) => setThemeId(e.target.value)}>
              {(() => {
                const builtIn = worlds.filter((w) => !w.owner);
                const teachers = worlds.filter((w) => w.owner);
                const option = (w: WorldChoice) => (
                  <option key={w.id} value={w.id}>
                    {w.owner ? `${w.name} (by ${w.owner})` : w.name}
                  </option>
                );
                if (!teachers.length) return builtIn.map(option);
                return (
                  <>
                    <optgroup label="Your teacher's worlds">{teachers.map(option)}</optgroup>
                    <optgroup label="Built-in worlds">{builtIn.map(option)}</optgroup>
                  </>
                );
              })()}
            </select>
            <div className="start-label">Rules</div>
            <div className="mode-picker" role="radiogroup" aria-label="Rules">
              <button
                type="button"
                role="radio"
                aria-checked={mode === "classic"}
                className={`mode-option ${mode === "classic" ? "mode-option-on" : ""}`}
                onClick={() => setMode("classic")}
              >
                <strong>Classic</strong>
                <span>12 stations, 3 questions each</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === "rush"}
                className={`mode-option ${mode === "rush" ? "mode-option-on" : ""}`}
                onClick={() => setMode("rush")}
              >
                <strong>Treasure Rush</strong>
                <span>Scattered resources, first come first served</span>
              </button>
            </div>
            <label className="class-code-label" htmlFor="class-code">
              Class code <span>(optional, from your teacher)</span>
            </label>
            <input
              id="class-code"
              className="start-input class-code-input"
              value={classCode}
              maxLength={12}
              placeholder="e.g. K7P2-QX9M"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setClassCode(e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ""))}
            />
            {classFound !== undefined && (
              <div className={`class-found ${classFound ? "" : "class-found-none"}`}>
                {classFound ? `✓ ${classFound}${worlds.length > BUILT_IN.length ? ": your teacher's worlds are in the World list above" : ""}` : "No class with this code"}
              </div>
            )}
            <button
              className="primary start-button"
              style={picked?.accent ? { background: picked.accent } : undefined}
              disabled={busy || !name.trim()}
              onClick={() => enter("create")}
            >
              Create a room
            </button>
          </div>

          <div className="start-or">or</div>

          <div className="start-section">
            <div className="start-section-title">Join a friend's room</div>
            <div className="join-row">
              <input
                className="start-input code-input"
                value={code}
                maxLength={5}
                placeholder="CODE"
                aria-label="Room code"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && enter("join")}
              />
              <button className="secondary" disabled={busy || !name.trim() || code.length !== 5} onClick={() => enter("join")}>
                Join
              </button>
            </div>
          </div>

          {busy && <p className="start-note">{savedSession() ? "Rejoining your match…" : "Connecting…"}</p>}
          {error && <p className="start-error">{error}</p>}
          <RecentReviews />
          <p className="version">Version {__BUILD_ID__}</p>
        </div>
        {picked && (
          <div className="start-world-tag" aria-hidden="true">
            <small>The world you picked</small>
            <b className={picked.name.length > 24 ? "start-world-long" : undefined}>{picked.name}</b>
            {about && <p>{about}</p>}
          </div>
        )}
      </div>
    );
  }

  // ---------- Lobby: code, players, host starts ----------
  if (showsLobby(view)) {
    const isHost = view.hostId === roomRef.current?.sessionId;
    const hostName = view.players.find((p) => p.id === view.hostId)?.name ?? "the host";
    // After a match, some players may still be looking at their results.
    const watching = view.phase === "ceremony" ? view.players.filter((p) => !p.inLobby) : [];
    return (
      <div className="start start-world start-lobby" key="start">
        <WorldBackdrop background={mapFor(view).background || undefined} dim />
        <div className="start-card lobby-card">
          <div className="lobby-world">{view.themeName}</div>
          {view.mode === "rush" && (
            <div className="lobby-mode" title="Resources are scattered around the map. Each one has one question: the first to answer it right takes it.">
              Treasure Rush
            </div>
          )}
          {view.className ? (
            <div className="lobby-class">Class: {view.className}</div>
          ) : (
            isHost && <div className="lobby-class lobby-class-none">No class code: results won't go to a teacher.</div>
          )}
          <div className="lobby-code-label">Room code</div>
          <div className="lobby-code" aria-label={`Room code ${view.code.split("").join(" ")}`}>
            {view.code}
          </div>
          <p className="start-note">Others open this website, type their name, and join with this code.</p>

          <div className="lobby-count">
            {view.players.length} {view.players.length === 1 ? "player" : "players"} in the room
          </div>
          <ul className="lobby-players">
            {view.players.map((p) => (
              <li key={p.id}>
                <span className="dot" style={{ background: hex(p.color) }} />
                <span className="lobby-name">{p.name}</span>
                {!p.connected && <span className="tag tag-away">Reconnecting…</span>}
                {p.connected && watching.includes(p) && <span className="tag tag-watching">Watching results</span>}
                {p.id === roomRef.current?.sessionId && <span className="tag">You</span>}
                {p.id === view.hostId && <span className="tag tag-host">Host</span>}
              </li>
            ))}
          </ul>

          {isHost && watching.length > 0 && (
            <p className="lobby-watching">
              {watching.length === 1 ? "1 player is" : `${watching.length} players are`} still looking at the results. If you start now,
               they leave the room and miss this match, so you may want to wait for them.
            </p>
          )}
          {isHost ? (
            <button className="primary start-button" onClick={() => roomRef.current?.send("start")}>
              Start the match
            </button>
          ) : (
            <p className="lobby-wait">Waiting for {hostName} to start the match…</p>
          )}
          <button className="secondary start-button lobby-leave" onClick={leaveRoom}>
            Leave room
          </button>
          <p className="version">Version {__BUILD_ID__}</p>
        </div>
        {toast && <div className="toast">{toast}</div>}
        {connection !== "ok" && <ConnectionNotice state={connection} />}
      </div>
    );
  }

  // ---------- The match ----------
  const me = view.me;
  const total = me ? me.living + me.treasure : 0;
  const low = view.remainingMs < 60_000;

  return (
    // Its own key: React must never reuse this box (with the map inside) for the lobby or start screen.
    <div className="game" key="game">
      <div ref={hostRef} className="game-canvas" />

      <div className="hud hud-top">
        <MuteButton />
        <div className="hud-title">{view.themeName}</div>
        <div className="hud-sub">
          Room {view.code} · {view.players.length} {view.players.length === 1 ? "player" : "players"}
        </div>
      </div>

      {view.phase !== "ceremony" && (
        <div className={`hud hud-timer ${low ? "hud-timer-low" : ""}`} aria-label="Time left">
          {clock(view.remainingMs)}
        </div>
      )}

      {view.phase === "return" && (
        <div className="return-banner" role="alert">
          <div className="return-title">Head back to the {mapFor(view).playground.name}!</div>
          <div>
            Everyone is teleported there in <strong>{clock(Math.max(0, view.remainingMs - view.teleportLeftMs))}</strong> · No new questions
          </div>
        </div>
      )}

      {me && view.phase !== "ceremony" && (
        <div className="hud-right">
        <div className="hud hud-score">
          <div className="score-row">
            <span className="score-label">Living</span>
            <span className="score-value">{me.living}</span>
          </div>
          <div className="score-row">
            <span className="score-label">{words(mapFor(view)).Treasure}</span>
            <span className="score-value">{me.treasure}</span>
          </div>
          <div className="score-row score-total">
            <span className="score-label">Total</span>
            <span className="score-value">{total}</span>
          </div>
          <div className="score-items">
            <span title={`Supplies (${words(mapFor(view)).food} and ${words(mapFor(view)).water})`}>
              <img src={`/icons/${typeIcon(mapFor(view), "food")}.svg`} alt="" width={20} height={20} /> {me.supplies} {me.supplies === 1 ? "supply" : "supplies"}
            </span>
            <span title={words(mapFor(view)).Shelter} className={me.hasShelter ? "" : "missing"}>
              <img src={`/icons/${typeIcon(mapFor(view), "shelter")}.svg`} alt="" width={20} height={20} />{" "}
              {me.hasShelter ? `${words(mapFor(view)).Shelter} ✓` : `No ${words(mapFor(view)).shelter}`}
            </span>
          </div>
          <NextCheckpoint view={view} />
          {view.mode === "rush" && view.waveLeftMs >= 0 && view.phase === "playing" && (
            <div className="hud-wave">Second wave of resources at {clock(view.waveLeftMs)}</div>
          )}
          {me.treasureLocked && (
            <div className="locked-note">
              🔒 {words(mapFor(view)).Treasure} locked: answer a {words(mapFor(view)).food}, {words(mapFor(view)).water} or {words(mapFor(view)).shelter} question
            </div>
          )}
        </div>
        <TopThree view={view} myId={roomRef.current?.sessionId ?? ""} />
        </div>
      )}

      <div className="hud hud-bottom" hidden={view.phase === "ceremony"}>
        Move with <kbd>↑</kbd>
        <kbd>↓</kbd>
        <kbd>←</kbd>
        <kbd>→</kbd> or <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> · {view.mode === "rush" ? "Pick up a resource" : "Open a location"} with <kbd>E</kbd>
      </div>

      {toast && <div className="toast">{toast}</div>}

      {connection !== "ok" && <ConnectionNotice state={connection} />}

      {checkpoint && view.phase === "playing" && <CheckpointCard c={checkpoint} view={view} />}

      {question && (
        <QuestionModal
          question={question}
          typeLabel={typeName(mapFor(view), question.type)}
          icon={typeIcon(mapFor(view), question.type)}
          result={result}
          invalid={invalid}
          waiting={waiting}
          onChoice={(i) => {
            setWaiting(true);
            roomRef.current?.send("answer", { choice: i });
          }}
          onText={(t) => {
            setWaiting(true);
            setInvalid(null);
            roomRef.current?.send("answer", { text: t });
          }}
          onNext={nextQuestion}
          onClose={closeQuestion}
          allowNext={view.phase === "playing"}
        />
      )}

      {view.phase === "ceremony" && (
        <Ceremony
          view={view}
          myId={roomRef.current?.sessionId ?? ""}
          onSkip={() => roomRef.current?.send("skip")}
          onAgain={() => roomRef.current?.send("again")}
          onLeave={leaveRoom}
          reviewToken={reviewToken}
        />
      )}
    </div>
  );
}

function ConnectionNotice({ state }: { state: "reconnecting" | "lost" }) {
  return (
    <div className="conn-notice" role="status">
      {state === "reconnecting" ? (
        <>
          <strong>Connection lost.</strong> Reconnecting… Your score and place are saved.
        </>
      ) : (
        <>
          <strong>Lost the connection to the match.</strong>{" "}
          <button className="secondary conn-retry" onClick={() => window.location.reload()}>
            Rejoin the match
          </button>
        </>
      )}
    </div>
  );
}

/** Sound on or off, remembered on this laptop. */
function MuteButton() {
  const [muted, setM] = useState(isMuted());
  useEffect(() => {
    const off = onMuteChange(setM);
    return () => void off();
  }, []);
  return (
    <button
      className="mute-btn"
      onClick={(e) => {
        setMuted(!muted);
        e.currentTarget.blur(); // keep the arrow keys for walking
      }}
      aria-label={muted ? "Turn sound on" : "Mute sound"}
      aria-pressed={muted}
      title={muted ? "Sound is off" : "Sound is on"}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
        {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
    </button>
  );
}

/** "Next checkpoint at 5:00": what it will do to this player if nothing changes. */

const STAGE_TITLE: Record<string, string> = { third: "Third place", second: "Second place", first: "First place" };
const STEP_OF: Record<string, number> = { third: 3, second: 2, first: 1 };

/** The winner ceremony: podium reveals, confetti, then banners for the top three and each player's own result. */
function Ceremony(props: { view: View; myId: string; onSkip(): void; onAgain(): void; onLeave(): void; reviewToken: string | null }) {
  const { view, myId } = props;
  const stage = view.ceremonyStage;
  const isHost = view.hostId === myId;
  const onStep = (n: number) => view.results.filter((r) => r.step === n);
  const winners = onStep(1);
  const mine = view.results.find((r) => r.id === myId);
  const reveal = STEP_OF[stage];

  return (
    <>
      {(stage === "first" || stage === "results") && winners.length > 0 && <Confetti key={stage === "first" ? "c1" : "c2"} />}

      {stage === "gather" && (
        <div className="stage-card">
          <div className="stage-title">Time's up!</div>
          <div>Everyone is at the {mapFor(view).playground.name}. Counting the scores…</div>
        </div>
      )}

      {reveal && (
        <div className={`stage-card ${reveal === 1 ? "stage-first" : ""}`}>
          <div className="stage-kicker">{reveal === 1 ? (onStep(1).length > 1 ? "Winners!" : "Winner!") : STAGE_TITLE[stage]}</div>
          {onStep(reveal).map((r) => (
            <div key={r.id} className="stage-name">
              <span className="dot" style={{ background: hex(r.color) }} /> {r.name} <span className="stage-score">{r.total} points</span>
            </div>
          ))}
        </div>
      )}

      {stage === "results" && <PodiumBanners view={view} />}

      {stage === "results" && mine && (
        <MyResult view={view} mine={mine} onAgain={props.onAgain} onLeave={props.onLeave} reviewToken={props.reviewToken} />
      )}

      {isHost && stage !== "results" && (
        <button className="secondary skip-button" onClick={props.onSkip}>
          Skip to results
        </button>
      )}
    </>
  );
}

/** The student's own recent results on this computer (kept 30 days). */
function RecentReviews() {
  const [list] = useState(() => savedReviews().slice(0, 3));
  if (list.length === 0) return null;
  return (
    <div className="start-reviews">
      <div className="start-section-title">Your recent results</div>
      <ul>
        {list.map((r) => (
          <li key={r.token}>
            <a href={reviewUrl(r.token)} target="_blank" rel="noopener">
              📖 {r.themeName || "Zeroland"} · room {r.code}
            </a>
            <small>
              {r.name} · {new Date(r.savedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}

const PLACE = { 1: "1st place", 2: "2nd place", 3: "3rd place" } as Record<number, string>;
const MEDAL = { 1: "🏆", 2: "🥈", 3: "🥉" } as Record<number, string>;
const BANNER = { 1: "gold", 2: "silver", 3: "bronze" } as Record<number, string>;

/** One banner per podium step, arranged like the podium: 2nd, 1st, 3rd. Tied players share a banner. */
function PodiumBanners({ view }: { view: View }) {
  const steps = [2, 1, 3].filter((n) => view.results.some((r) => r.step === n));
  return (
    <div className="banners">
      {steps.map((n) => {
        const rows = view.results.filter((r) => r.step === n);
        const tie = rows.length > 1;
        return (
          <div key={n} className={`banner banner-${BANNER[n]}`}>
            {n === 1 && <div className="banner-ribbon">{tie ? "WINNERS" : "WINNER"}</div>}
            <div className="banner-medal">{MEDAL[n]}</div>
            <div className="banner-place">
              {PLACE[n]}
              {tie ? " · tie" : ""}
            </div>
            <div className={`banner-names ${rows.length > 2 ? "banner-names-many" : ""}`}>{joinNames(rows.map((r) => r.name))}</div>
            <div className="banner-points">
              {rows[0].total} points{tie ? " each" : ""}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The player's own place at the bottom, with an encouraging sentence and a fact about their game. */
function MyResult(props: { view: View; mine: FinalRow; onAgain(): void; onLeave(): void; reviewToken: string | null }) {
  const { view, mine } = props;
  const style = BANNER[mine.step] ?? "other";
  return (
    <div className={`my-result my-result-${style}`} role="status">
      <div className="my-rank">
        <b>#{mine.rank}</b>
        <small>of {view.results.length}</small>
      </div>
      <div className="my-text">
        <div className="my-who">
          Your result · {mine.name}
          {mine.step ? ` · ${PLACE[mine.step]}` : ""}
        </div>
        <div className="my-points">
          {mine.step ? `${MEDAL[mine.step]} ` : ""}
          {mine.total} points{" "}
          <span>
            ({mine.living} living + {mine.treasure} {words(mapFor(view)).treasure})
          </span>
        </div>
        <div className="my-cheer">
          {cheerFor(mine, view.results, view.themeName, `${words(mapFor(view)).food} and ${words(mapFor(view)).water}`)}
        </div>
        <div className="my-fact">{factFor(mine)}</div>
        {props.reviewToken ? (
          <a className="my-review" href={reviewUrl(props.reviewToken)} target="_blank" rel="noopener">
            📖 Review my answers
          </a>
        ) : (
          <span className="my-review my-review-wait">Saving your answers…</span>
        )}
      </div>
      <div className="my-buttons">
        <button className="my-again" onClick={props.onAgain}>
          Play again with this room
        </button>
        <button className="my-leave" onClick={props.onLeave}>
          Leave room
        </button>
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ["#f2c94c", "#e2463b", "#2f8fe0", "#2e9e5b", "#9b4dca", "#f29b1d"];

function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 90 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 1.2,
      duration: 2.4 + Math.random() * 1.6,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      rotate: Math.random() * 360,
    })),
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            transform: `rotate(${p.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}

/** The live top 3 under the score box: everyone in the match ranked by living + treasure; ties share a rank.
 *  Always 3 rows at most, whether or not this player is among them. */
function TopThree({ view, myId }: { view: View; myId: string }) {
  const playing = view.players.filter((p) => !p.inLobby);
  if (playing.length === 0) return null;
  const sorted = [...playing].sort((a, b) => b.total - a.total || a.joinOrder - b.joinOrder);
  const rows = sorted.slice(0, 3).map((p) => ({ ...p, rank: 1 + playing.filter((o) => o.total > p.total).length }));
  return (
    <div className="hud hud-top3">
      <div className="top3-title">🏆 Top 3 right now</div>
      {rows.map((p) => (
        <div key={p.id} className={`top3-row ${p.id === myId ? "top3-me" : ""}`}>
          <span className={`top3-rank top3-rank-${Math.min(p.rank, 3)}`}>{p.rank}</span>
          <span className="top3-dot" style={{ background: hex(p.color) }} />
          <span className="top3-name">{p.id === myId ? `${p.name} (you)` : p.name}</span>
          <span className="top3-score">{p.total}</span>
        </div>
      ))}
    </div>
  );
}

function NextCheckpoint({ view }: { view: View }) {
  const me = view.me;
  if (!me || view.phase !== "playing") return null;
  const next = view.checkpointsLeftMs[0];
  if (next === undefined) return <div className="cp-next cp-none">No more checkpoints</div>;
  const shelterToo = view.shelterCheckLeftMs >= 0 && Math.abs(view.shelterCheckLeftMs - next) < 500;
  const willLose = (me.supplies > 0 ? 0 : view.supplyPenalty) + (shelterToo && !me.hasShelter ? view.shelterPenalty : 0);
  return (
    <div className={`cp-next ${willLose ? "cp-warn" : ""}`}>
      <div className="cp-next-title">Next checkpoint at {clock(next)}</div>
      <div>{me.supplies > 0 ? "Uses 1 supply" : `No supply: −${view.supplyPenalty} living`}</div>
      {shelterToo && (
        <div>{me.hasShelter ? `${words(mapFor(view)).Shelter} check: safe ✓` : `${words(mapFor(view)).Shelter} check: −${view.shelterPenalty} living`}</div>
      )}
    </div>
  );
}

function CheckpointCard({ c, view }: { c: CheckpointMsg; view: View }) {
  const lost = c.supplyLoss + c.shelterLoss;
  const capped = (c.supplyLoss > 0 && c.supplyLoss < view.supplyPenalty) || (c.shelterLoss > 0 && c.shelterLoss < view.shelterPenalty);
  return (
    <div className={`cp-card ${lost ? "cp-card-bad" : "cp-card-ok"}`} role="status">
      <div className="cp-card-title">Checkpoint at {c.clock}</div>
      {c.usedSupply && <div>Used 1 supply ✓</div>}
      {c.supplyLoss > 0 && <div>No supply: −{c.supplyLoss} living</div>}
      {c.shelterOk && <div>{words(mapFor(view)).Shelter} ✓</div>}
      {c.shelterLoss > 0 && (
        <div>
          No {words(mapFor(view)).shelter}: −{c.shelterLoss} living
        </div>
      )}
      {capped && <div className="cp-card-note">(Living points can't go below 0.)</div>}
      {c.treasureLocked && (
        <div className="cp-card-lock">
          Living points are 0: {words(mapFor(view)).treasure} is locked until you answer a {words(mapFor(view)).food}, {words(mapFor(view)).water} or{" "}
          {words(mapFor(view)).shelter} question.
        </div>
      )}
    </div>
  );
}
