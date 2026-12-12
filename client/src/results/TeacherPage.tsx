// The teacher's results page: /teacher. Password, then the saved matches, then one match's class results.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import AttemptList, { LevelChips } from "./AttemptList";
import { LEVELS, LEVEL_NAMES, TYPE_NAME, clock, colorHex, day, when, type MatchSummary, type PlayerResult } from "./types";
import "../game/GameApp.css";
import "./results.css";

const PASSWORD_KEY = "zeroland-teacher";

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, password: string, method = "GET"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: { "x-teacher-password": password } });
  } catch {
    throw new ApiError(0, "Couldn't reach the Zeroland server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.message ?? "Something went wrong.");
  return body as T;
}

export default function TeacherPage() {
  const [password, setPassword] = useState<string | null>(() => sessionStorage.getItem(PASSWORD_KEY));
  const [storage, setStorage] = useState<string | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Zeroland · Teacher results";
  }, []);

  const signOut = () => {
    sessionStorage.removeItem(PASSWORD_KEY);
    setPassword(null);
    setMatchId(null);
  };

  if (!password) {
    return (
      <SignIn
        onSignedIn={(pw, kind) => {
          sessionStorage.setItem(PASSWORD_KEY, pw);
          setPassword(pw);
          setStorage(kind);
        }}
      />
    );
  }
  return (
    <div className="tp-page">
      <header className="tp-header">
        <a className="rv-brand" href="/teacher" onClick={(e) => (e.preventDefault(), setMatchId(null))}>
          Zeroland <span>Teacher results</span>
        </a>
        <button className="tp-link" onClick={signOut}>
          Sign out
        </button>
      </header>
      {storage === "memory" && (
        <div className="tp-warning">
          Results aren't being saved permanently yet: Firebase isn't set up on the server, so these results disappear when the server
          restarts or updates.
        </div>
      )}
      {matchId ? (
        <MatchDetail id={matchId} password={password} onBack={() => setMatchId(null)} onSignOut={signOut} />
      ) : (
        <MatchList password={password} onOpen={setMatchId} onStorage={setStorage} onSignOut={signOut} />
      )}
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn(password: string, storage: string): void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call<{ storage: string }>("/api/teacher/check", pw);
      onSignedIn(pw, r.storage);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="start">
      <form className="start-card tp-signin" onSubmit={submit}>
        <h1>Teacher results</h1>
        <p className="start-theme">Zeroland</p>
        <label className="start-label" htmlFor="tp-password">
          Teacher password
        </label>
        <input
          id="tp-password"
          className="start-input"
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          autoFocus
        />
        <button className="primary start-button" type="submit" disabled={busy || !pw}>
          {busy ? "Checking…" : "Sign in"}
        </button>
        {error && <p className="start-error">{error}</p>}
      </form>
    </div>
  );
}

function MatchList(props: { password: string; onOpen(id: string): void; onStorage(kind: string): void; onSignOut(): void }) {
  const { password, onStorage, onSignOut } = props;
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await call<{ storage: string; matches: MatchSummary[] }>("/api/teacher/matches", password);
      setMatches(r.matches);
      onStorage(r.storage);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onSignOut();
      setError((e as Error).message);
    }
  }, [password, onStorage, onSignOut]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="tp-main">
      <div className="tp-title-row">
        <h1>Saved matches</h1>
        <button className="secondary" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <p className="tp-sub">Results are kept for 30 days. Open a match to see every student's results.</p>
      {error && <p className="start-error">{error}</p>}
      {!matches && !error && <p className="tp-sub">Loading…</p>}
      {matches && matches.length === 0 && <p className="tp-empty">No matches saved yet. Results appear here as soon as a match ends.</p>}
      {matches && matches.length > 0 && (
        <table className="tp-table tp-matches">
          <thead>
            <tr>
              <th>When</th>
              <th>Room</th>
              <th>World</th>
              <th className="num">Players</th>
              <th>Top 3</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => (
              <tr key={m.id} className="tp-clickable" onClick={() => props.onOpen(m.id)}>
                <td>{when(m.endedAt)}</td>
                <td className="tp-code">{m.code}</td>
                <td>{m.themeName}</td>
                <td className="num">{m.playerCount}</td>
                <td className="tp-top">{m.top.map((t) => `${t.rank}. ${t.name} (${t.total})`).join("  ·  ")}</td>
                <td className="tp-open">Open ›</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

function MatchDetail(props: { id: string; password: string; onBack(): void; onSignOut(): void }) {
  const { id, password, onSignOut } = props;
  const [data, setData] = useState<{ match: MatchSummary; players: PlayerResult[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    call<{ match: MatchSummary; players: PlayerResult[] }>(`/api/teacher/matches/${id}`, password)
      .then(setData)
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onSignOut() : setError(e.message)));
  }, [id, password, onSignOut]);

  const missed = useMemo(() => (data ? mostMissed(data.players) : []), [data]);
  const classLevels = useMemo(() => {
    const out = { fundamental: { attempted: 0, correct: 0 }, medium: { attempted: 0, correct: 0 }, hard: { attempted: 0, correct: 0 } };
    for (const p of data?.players ?? []) for (const l of LEVELS) {
      out[l].attempted += p.levels[l].attempted;
      out[l].correct += p.levels[l].correct;
    }
    return out;
  }, [data]);

  const remove = async () => {
    try {
      await call(`/api/teacher/matches/${id}`, password, "DELETE");
      props.onBack();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (error)
    return (
      <main className="tp-main">
        <button className="tp-link" onClick={props.onBack}>
          ‹ All matches
        </button>
        <p className="start-error">{error}</p>
      </main>
    );
  if (!data) return <main className="tp-main tp-sub">Loading…</main>;
  const { match, players } = data;

  return (
    <main className="tp-main">
      <button className="tp-link" onClick={props.onBack}>
        ‹ All matches
      </button>
      <div className="tp-title-row">
        <div>
          <h1>
            Room {match.code} · {match.themeName}
          </h1>
          <p className="tp-sub">
            {when(match.startedAt)}–{clock(match.endedAt)} · {match.playerCount} players · kept until {day(match.expiresAt)}
          </p>
        </div>
        <div className="tp-actions">
          <button className="secondary" onClick={() => download(classCsv(match, players), fileName(match, "class results"))}>
            Download class results (CSV)
          </button>
          <button className="secondary" onClick={() => download(answersCsv(match, players), fileName(match, "every answer"))}>
            Download every answer (CSV)
          </button>
          {confirmDelete ? (
            <span className="tp-confirm">
              Delete this match for good?
              <button className="tp-danger" onClick={() => void remove()}>
                Delete
              </button>
              <button className="tp-link" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button className="tp-link tp-delete" onClick={() => setConfirmDelete(true)}>
              Delete match
            </button>
          )}
        </div>
      </div>

      <div className="tp-class">
        <span className="tp-class-label">Whole class</span>
        <LevelChips levels={classLevels} />
      </div>

      <table className="tp-table tp-students">
        <thead>
          <tr>
            <th className="num">Rank</th>
            <th>Name</th>
            <th className="num">Living</th>
            <th className="num">Treasure</th>
            <th className="num">Total</th>
            {LEVELS.map((l) => (
              <th key={l} className="num" title="correct / answered">
                {LEVEL_NAMES[l]}
                <small>correct / answered</small>
              </th>
            ))}
            <th className="num" title="Questions still open when time ran out">
              Not finished
            </th>
            <th className="num" title="Checkpoints where they had no supply and lost living points">
              Hungry
            </th>
            <th />
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const key = `${p.rank}-${p.name}`;
            const isOpen = open === key;
            const notFinished = p.attempts.filter((a) => a.correct === null).length;
            return (
              <Fragment key={key}>
                <tr className={`tp-clickable ${isOpen ? "tp-row-open" : ""}`} onClick={() => setOpen(isOpen ? null : key)}>
                  <td className="num">{p.rank}</td>
                  <td>
                    <span className="tp-dot" style={{ background: colorHex(p.color) }} />
                    {p.name}
                  </td>
                  <td className="num">{p.living}</td>
                  <td className="num">{p.treasure}</td>
                  <td className="num tp-total">{p.total}</td>
                  {LEVELS.map((l) => (
                    <td key={l} className="num">
                      {p.levels[l].attempted ? `${p.levels[l].correct} / ${p.levels[l].attempted}` : "–"}
                    </td>
                  ))}
                  <td className="num">{notFinished || "–"}</td>
                  <td className="num">{p.hungry || "–"}</td>
                  <td className="tp-open">{isOpen ? "Hide" : "Answers ›"}</td>
                </tr>
                {isOpen && (
                  <tr className="tp-detail">
                    <td colSpan={11}>
                      <AttemptList attempts={p.attempts} you={false} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      <h2>Most-missed questions</h2>
      {missed.length === 0 ? (
        <p className="tp-sub">No wrong answers in this match.</p>
      ) : (
        <table className="tp-table tp-missed">
          <thead>
            <tr>
              <th>Question</th>
              <th>Where</th>
              <th>Level</th>
              <th className="num">Wrong</th>
              <th className="num">Answered</th>
            </tr>
          </thead>
          <tbody>
            {missed.map((q) => (
              <tr key={q.questionId}>
                <td>
                  {q.text}
                  <div className="tp-answer">Answer: {q.correctAnswer}</div>
                </td>
                <td>
                  {TYPE_NAME[q.locationType] ?? q.locationType} · {q.locationLabel}
                </td>
                <td>{LEVEL_NAMES[q.level]}</td>
                <td className="num">{q.wrong}</td>
                <td className="num">{q.answered}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

/** Questions with at least one wrong answer, most wrong first (at most 10). */
function mostMissed(players: PlayerResult[]) {
  const by = new Map<string, { questionId: string; text: string; level: PlayerResult["attempts"][0]["level"]; locationType: string; locationLabel: string; correctAnswer?: string; wrong: number; answered: number }>();
  for (const p of players)
    for (const a of p.attempts) {
      if (a.correct === null) continue;
      const q = by.get(a.questionId) ?? {
        questionId: a.questionId, text: a.text, level: a.level, locationType: a.locationType, locationLabel: a.locationLabel,
        correctAnswer: a.correctAnswer, wrong: 0, answered: 0,
      };
      q.answered += 1;
      if (!a.correct) q.wrong += 1;
      by.set(a.questionId, q);
    }
  return [...by.values()]
    .filter((q) => q.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || b.wrong / b.answered - a.wrong / a.answered)
    .slice(0, 10);
}

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");

function classCsv(match: MatchSummary, players: PlayerResult[]) {
  const head = ["Rank", "Name", "Living", "Treasure", "Total"];
  for (const l of LEVELS) head.push(`${LEVEL_NAMES[l]} correct`, `${LEVEL_NAMES[l]} answered`);
  head.push("Not finished", "Hungry checkpoints", "Room", "Date");
  return csv([
    head,
    ...players.map((p) => [
      p.rank, p.name, p.living, p.treasure, p.total,
      ...LEVELS.flatMap((l) => [p.levels[l].correct, p.levels[l].attempted]),
      p.attempts.filter((a) => a.correct === null).length, p.hungry, match.code, when(match.endedAt),
    ]),
  ]);
}

function answersCsv(match: MatchSummary, players: PlayerResult[]) {
  return csv([
    ["Name", "#", "Time", "Location", "Type", "Level", "Question", "Their answer", "Result", "Correct answer", "Reward", "Room", "Date"],
    ...players.flatMap((p) =>
      p.attempts.map((a) => [
        p.name, a.n, `${Math.floor(a.atSeconds / 60)}:${String(a.atSeconds % 60).padStart(2, "0")}`, a.locationLabel,
        TYPE_NAME[a.locationType] ?? a.locationType, LEVEL_NAMES[a.level], a.text, a.given ?? "",
        a.correct === null ? "Not finished" : a.correct ? "Correct" : "Wrong", a.correctAnswer ?? "", a.reward, match.code, when(match.endedAt),
      ]),
    ),
  ]);
}

const fileName = (m: MatchSummary, what: string) => `Zeroland ${m.code} ${new Date(m.endedAt).toISOString().slice(0, 10)} ${what}.csv`;

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
