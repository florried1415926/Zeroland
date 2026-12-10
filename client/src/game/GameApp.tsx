import { useCallback, useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { Client, type Room } from "@colyseus/sdk";
import type { MapData } from "../../../shared/mapTypes";
import type { DeniedMsg, InvalidMsg, PositionMsg, QuestionMsg, ResultMsg } from "../../../shared/protocol";
import unitCircleMap from "../../../shared/maps/unit-circle.json";
import { SERVER_URL } from "../net";
import { WorldScene } from "./WorldScene";
import QuestionModal from "./QuestionModal";
import "./GameApp.css";

const MAP = unitCircleMap as MapData;

interface Hud {
  remainingMs: number;
  phase: string;
  living: number;
  treasure: number;
  supplies: number;
  hasShelter: boolean;
}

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

export default function GameApp() {
  const [screen, setScreen] = useState<"start" | "connecting" | "playing">("start");
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("zeroland-name") ?? "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [question, setQuestion] = useState<QuestionMsg | null>(null);
  const [result, setResult] = useState<ResultMsg | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2500);
  }, []);

  async function start() {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return;
    try {
      localStorage.setItem("zeroland-name", trimmed);
    } catch {
      /* private browsing: fine */
    }
    setScreen("connecting");
    setError(null);
    try {
      const room = await new Client(SERVER_URL).create("match", { name: trimmed, themeId: MAP.id });
      roomRef.current = room;
      wireRoom(room);
      await firstStateWithMe(room);
      setScreen("playing");
    } catch {
      roomRef.current?.leave();
      roomRef.current = null;
      setError("Couldn't reach the game server. It may be waking up: try again in a minute.");
      setScreen("start");
    }
  }

  function wireRoom(room: Room) {
    room.onStateChange((state: any) => {
      const me = state.players?.get(room.sessionId);
      if (!me) return;
      setHud({
        remainingMs: state.remainingMs,
        phase: state.phase,
        living: me.living,
        treasure: me.treasure,
        supplies: me.supplies,
        hasShelter: me.hasShelter,
      });
      sceneRef.current?.refreshBanner();
      if (state.phase === "ended") {
        setQuestion(null);
        setResult(null);
        sceneRef.current?.setInputEnabled(false);
      }
    });
    room.onMessage("question", (q: QuestionMsg) => {
      setQuestion(q);
      setResult(null);
      setInvalid(null);
      setWaiting(false);
      sceneRef.current?.setInputEnabled(false);
    });
    room.onMessage("result", (r: ResultMsg) => {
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
    room.onLeave(() => showToast("Disconnected from the game server."));
  }

  // Start Phaser once the room is ready, at the spawn point the server chose.
  useEffect(() => {
    if (screen !== "playing" || !roomRef.current || gameRef.current) return;
    const room = roomRef.current;
    const me = (room.state as any)?.players?.get?.(room.sessionId);
    if (!me) return;
    const scene = new WorldScene({
      map: MAP,
      playerName: me.name,
      start: { x: me.x, y: me.y },
      controller: {
        sendMove: (x, y) => room.send("move", { x, y }),
        requestOpen: (locationId) => room.send("open", { locationId }),
        progressAt: (locationId) => (room.state as any).players.get(room.sessionId)?.progress?.get(locationId) ?? 0,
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
  }, [screen]);

  useEffect(
    () => () => {
      gameRef.current?.destroy(true);
      roomRef.current?.leave();
    },
    [],
  );

  function closeQuestion() {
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

  if (screen !== "playing") {
    return (
      <div className="start">
        <div className="start-card">
          <img src="/icons/treasure.svg" alt="" width={64} height={64} />
          <h1>Zeroland</h1>
          <p className="start-theme">{MAP.name}</p>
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
            onKeyDown={(e) => e.key === "Enter" && start()}
          />
          <button className="primary start-button" disabled={!name.trim() || screen === "connecting"} onClick={start}>
            {screen === "connecting" ? "Connecting…" : "Start a practice match"}
          </button>
          {error && <p className="start-error">{error}</p>}
          <p className="start-note">
            7 minutes. Walk to food, water, shelter and treasure, press <kbd>E</kbd>, and answer questions to score.
          </p>
        </div>
      </div>
    );
  }

  const total = hud ? hud.living + hud.treasure : 0;
  const low = hud ? hud.remainingMs < 60_000 : false;

  return (
    <div className="game">
      <div ref={hostRef} className="game-canvas" />

      <div className="hud hud-top">
        <div className="hud-title">{MAP.name}</div>
        <div className="hud-sub">Practice match</div>
      </div>

      {hud && (
        <div className={`hud hud-timer ${low ? "hud-timer-low" : ""}`} aria-label="Time left">
          {clock(hud.remainingMs)}
        </div>
      )}

      {hud && (
        <div className="hud hud-score">
          <div className="score-row">
            <span className="score-label">Living</span>
            <span className="score-value">{hud.living}</span>
          </div>
          <div className="score-row">
            <span className="score-label">Treasure</span>
            <span className="score-value">{hud.treasure}</span>
          </div>
          <div className="score-row score-total">
            <span className="score-label">Total</span>
            <span className="score-value">{total}</span>
          </div>
          <div className="score-items">
            <span title="Supplies (food and water)">
              <img src="/icons/food.svg" alt="" width={20} height={20} /> {hud.supplies} {hud.supplies === 1 ? "supply" : "supplies"}
            </span>
            <span title="Shelter" className={hud.hasShelter ? "" : "missing"}>
              <img src="/icons/shelter.svg" alt="" width={20} height={20} /> {hud.hasShelter ? "Shelter ✓" : "No shelter"}
            </span>
          </div>
        </div>
      )}

      <div className="hud hud-bottom">
        Move with <kbd>↑</kbd>
        <kbd>↓</kbd>
        <kbd>←</kbd>
        <kbd>→</kbd> or <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> · Open a location with <kbd>E</kbd>
      </div>

      {toast && <div className="toast">{toast}</div>}

      {question && (
        <QuestionModal
          question={question}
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
        />
      )}

      {hud?.phase === "ended" && (
        <div className="modal-backdrop">
          <div className="modal end-card">
            <div className="end-title">Time's up!</div>
            <div className="end-scores">
              <div>
                <span>Living</span>
                <strong>{hud.living}</strong>
              </div>
              <div>
                <span>Treasure</span>
                <strong>{hud.treasure}</strong>
              </div>
              <div className="end-total">
                <span>Total</span>
                <strong>{total}</strong>
              </div>
            </div>
            <button className="primary" onClick={() => window.location.reload()}>
              Play again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
