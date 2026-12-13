// A student's own results for one match: /review/<private link>. Only the questions they attempted.
import { useEffect, useState } from "react";
import AttemptList, { LevelChips } from "./AttemptList";
import { day, nameOf, when, type PlayerResult } from "./types";
import "./results.css";

interface ReviewData {
  match: { code: string; themeName: string; startedAt: number; endedAt: number; expiresAt: number; playerCount: number; typeNames?: Record<string, string> | null };
  player: PlayerResult;
}

export default function ReviewPage({ token }: { token: string }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let tries = 0;
    // Right after a match the save can take a moment: try a few times before giving up.
    const load = async () => {
      try {
        const res = await fetch(`/api/review/${encodeURIComponent(token)}`);
        const body = await res.json().catch(() => ({}));
        if (stop) return;
        if (res.ok) return setData(body as ReviewData);
        if (res.status === 404 && ++tries < 4) return void setTimeout(load, 1500);
        setError(body.message ?? "These results aren't available.");
      } catch {
        if (!stop) setError("Couldn't reach the Zeroland server. Check your connection and reload the page.");
      }
    };
    void load();
    return () => {
      stop = true;
    };
  }, [token]);

  useEffect(() => {
    document.title = "Zeroland · My answers";
  }, []);

  if (error) {
    return (
      <div className="rv-page">
        <div className="rv-message">
          <h1>Results not found</h1>
          <p>{error}</p>
          <a className="rv-link" href="/">
            Back to Zeroland
          </a>
        </div>
      </div>
    );
  }
  if (!data) return <div className="loading">Loading your results…</div>;

  const { match, player } = data;
  const finished = player.attempts.filter((a) => a.correct !== null);
  const right = finished.filter((a) => a.correct).length;
  return (
    <div className="rv-page">
      <header className="rv-header">
        <a className="rv-brand" href="/">
          Zeroland
        </a>
        <div className="rv-match">
          {match.themeName} · {when(match.startedAt)} · Room {match.code}
        </div>
      </header>

      <section className="rv-summary">
        <div className="rv-rank">
          <b>#{player.rank}</b>
          <small>of {match.playerCount}</small>
        </div>
        <div>
          <h1>{player.name}'s answers</h1>
          <div className="rv-points">
            {player.total} points <span>({player.living} living + {player.treasure} {nameOf("treasure", match.typeNames).toLowerCase()})</span>
          </div>
          <div className="rv-score">
            {right} of {finished.length} {finished.length === 1 ? "question" : "questions"} correct
          </div>
          <LevelChips levels={player.levels} />
        </div>
      </section>

      <AttemptList attempts={player.attempts} you names={match.typeNames} />

      <p className="rv-footnote">These results are kept until {day(match.expiresAt)}. Anyone with this link can see this page, so keep it to yourself.</p>
    </div>
  );
}
