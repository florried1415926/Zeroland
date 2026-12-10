import { useEffect, useRef, useState } from "react";
import { Client, type Room } from "@colyseus/sdk";
import "./ConnectionTest.css";

// Milestone 1: connection test for the school network.
// Step 1 checks a normal web request, step 2 a live (WebSocket) game
// connection, step 3 measures speed, step 4 shows how many devices are on.

type Status = "waiting" | "checking" | "ok" | "failed";

const serverUrl = import.meta.env.DEV ? "http://localhost:2567" : window.location.origin;

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /CrOS/.test(ua) ? "Chromebook"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "Mac"
    : /Android/.test(ua) ? "Android"
    : /iPhone|iPad/.test(ua) ? "iOS"
    : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Edg\//.test(ua) ? "Edge"
    : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${browser}`;
}

function StepRow({ n, title, status, detail }: { n: number; title: string; status: Status; detail: string }) {
  const icon = status === "ok" ? "✓" : status === "failed" ? "✕" : status === "checking" ? "…" : "·";
  return (
    <li className={`step step-${status}`}>
      <span className="step-icon" aria-hidden="true">{icon}</span>
      <div>
        <div className="step-title">{n}. {title}</div>
        <div className="step-detail">{detail}</div>
      </div>
    </li>
  );
}

export default function ConnectionTest() {
  const [http, setHttp] = useState<Status>("checking");
  const [httpDetail, setHttpDetail] = useState("Contacting the server…");
  const [live, setLive] = useState<Status>("waiting");
  const [liveDetail, setLiveDetail] = useState("Waits for step 1.");
  const [speed, setSpeed] = useState<Status>("waiting");
  const [speedDetail, setSpeedDetail] = useState("Waits for step 2.");
  const [players, setPlayers] = useState<number | null>(null);
  const roomRef = useRef<Room | null>(null);

  useEffect(() => {
    let cancelled = false;
    const samples: number[] = [];
    let pingTimer: number | undefined;

    async function run() {
      // Step 1: ordinary web request.
      try {
        const started = performance.now();
        const res = await fetch(`${serverUrl}/healthz`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await res.json();
        if (cancelled) return;
        setHttp("ok");
        setHttpDetail(`Server reached in ${Math.round(performance.now() - started)} ms.`);
      } catch {
        if (cancelled) return;
        setHttp("failed");
        setHttpDetail("Couldn't reach the server. It may be waking up (about a minute on the free plan): reload this page shortly. If it keeps failing, the school network may be blocking this website.");
        return;
      }

      // Step 2: live WebSocket connection into a game room.
      setLive("checking");
      setLiveDetail("Opening a live connection…");
      try {
        const client = new Client(serverUrl);
        const room = await client.joinOrCreate("connection_test", { device: deviceLabel() });
        if (cancelled) { room.leave(); return; }
        roomRef.current = room;
        setLive("ok");
        setLiveDetail("Live connection works. The game can run on this network.");

        room.onStateChange((state: any) => setPlayers(state.players?.size ?? 0));
        room.onLeave(() => {
          setLive("failed");
          setLiveDetail("The live connection was closed. Reload the page to try again.");
        });

        // Step 3: round-trip speed through the room.
        setSpeed("checking");
        setSpeedDetail("Measuring…");
        room.onMessage("echo", (sentAt: number) => {
          samples.push(performance.now() - sentAt);
          if (samples.length > 20) samples.shift();
          const sorted = [...samples].sort((a, b) => a - b);
          const median = Math.round(sorted[Math.floor(sorted.length / 2)]);
          const verdict = median < 150 ? "Good for the game." : median < 300 ? "Playable; movement may feel slightly delayed." : "Slow; movement will feel laggy.";
          setSpeed(median < 300 ? "ok" : "failed");
          setSpeedDetail(`Typical round trip: ${median} ms. ${verdict}`);
        });
        pingTimer = window.setInterval(() => room.send("echo", performance.now()), 1000);
      } catch {
        if (cancelled) return;
        setLive("failed");
        setLiveDetail("Step 1 worked but the live connection failed. The school network is probably blocking WebSockets. Ask IT to allow WebSocket (wss://) connections to this website's address.");
      }
    }

    run();
    return () => {
      cancelled = true;
      if (pingTimer) window.clearInterval(pingTimer);
      roomRef.current?.leave();
      roomRef.current = null;
    };
  }, []);

  const allOk = http === "ok" && live === "ok" && speed === "ok";

  return (
    <main className="page">
      <h1>Zeroland</h1>
      <p className="subtitle">Connection test</p>

      <ol className="steps">
        <StepRow n={1} title="Reach the server" status={http} detail={httpDetail} />
        <StepRow n={2} title="Open a live game connection" status={live} detail={liveDetail} />
        <StepRow n={3} title="Measure connection speed" status={speed} detail={speedDetail} />
      </ol>

      <section className="players">
        <div className="players-count">{players ?? "–"}</div>
        <div className="players-label">
          {players === 1 ? "device connected" : "devices connected"} right now.
          Open this page on more devices and the number goes up on every screen.
        </div>
      </section>

      {allOk && <p className="result-ok">All checks passed on this device ({deviceLabel()}).</p>}
    </main>
  );
}
