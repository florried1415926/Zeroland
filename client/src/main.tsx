import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import ConnectionTest from "./ConnectionTest.tsx";

// Two pages for now: the game at "/" and the network check at "/test".
// The game (and the Phaser engine) loads only when needed, so /test stays small.
const GameApp = lazy(() => import("./game/GameApp.tsx"));
const isTestPage = window.location.pathname.replace(/\/+$/, "") === "/test";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isTestPage ? (
      <ConnectionTest />
    ) : (
      <Suspense fallback={<div className="loading">Loading Zeroland…</div>}>
        <GameApp />
      </Suspense>
    )}
  </StrictMode>,
);
