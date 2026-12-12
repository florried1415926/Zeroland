import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import ConnectionTest from "./ConnectionTest.tsx";

// Pages: the game at "/", the network check at "/test", the teacher's results at "/teacher" and each
// student's own answers at "/review/<private link>". Each loads only what it needs (the game brings Phaser).
const GameApp = lazy(() => import("./game/GameApp.tsx"));
const TeacherPage = lazy(() => import("./results/TeacherPage.tsx"));
const ReviewPage = lazy(() => import("./results/ReviewPage.tsx"));
const path = window.location.pathname.replace(/\/+$/, "");
const reviewToken = /^\/review\/([A-Za-z0-9_-]+)$/.exec(path)?.[1];

function Page() {
  if (path === "/test") return <ConnectionTest />;
  if (path === "/teacher") return <TeacherPage />;
  if (reviewToken) return <ReviewPage token={reviewToken} />;
  return <GameApp />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<div className="loading">Loading Zeroland…</div>}>
      <Page />
    </Suspense>
  </StrictMode>,
);
