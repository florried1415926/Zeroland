// The teacher's page: /teacher. Sign in with Google, make class codes, see the matches played with them.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import AttemptList, { LevelChips } from "./AttemptList";
import { loadTeacherAuth, type TeacherAuth, type TeacherUser } from "./teacherAuth";
import { call, currentAuth, setApiAuth } from "./teacherApi";
import QuestionsTab from "./QuestionsTab";
import SettingsTab from "./SettingsTab";
import WorldsTab, { WorldPicker } from "./WorldsTab";
import { LEVELS, LEVEL_NAMES, TYPE_NAME, nameOf, clock, colorHex, day, when, type MatchSummary, type PlayerResult } from "./types";
import "../game/GameApp.css";
import "./results.css";

interface ClassInfo {
  code: string;
  shown: string;
  name: string;
  createdAt: number;
}

interface Me {
  uid: string;
  email: string;
  name: string;
  storage: string;
  unownedMatches: number;
}

export default function TeacherPage() {
  const [ready, setReady] = useState<TeacherAuth | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [user, setUser] = useState<TeacherUser | null | undefined>(undefined);
  const [matchId, setMatchId] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Zeroland · Teacher";
    let stop = () => {};
    loadTeacherAuth()
      .then((a) => {
        setApiAuth(a, () => void currentAuth()?.signOut());
        setReady(a);
        stop = a.watch(setUser);
      })
      .catch(() => setLoadError("Couldn't reach the Zeroland server. Check your connection and reload the page."));
    return () => stop();
  }, []);

  const signOut = useCallback(() => {
    void currentAuth()?.signOut();
    setMatchId(null);
  }, []);
  const [tab, setTab] = useState<"results" | "worlds" | "questions" | "settings">("results");
  /** The world the Questions and Game settings tabs work on */
  const [worldId, setWorldIdState] = useState(() => sessionStorage.getItem("zeroland-teacher-world") ?? "unit-circle");
  const setWorldId = (id: string) => {
    setWorldIdState(id);
    sessionStorage.setItem("zeroland-teacher-world", id);
  };
  const picker = <WorldPicker value={worldId} onChange={setWorldId} />;

  if (loadError) return <Message title="Teacher page">{loadError}</Message>;
  if (!ready || user === undefined) return <div className="loading">Loading…</div>;
  if (ready.mode === "none") {
    return (
      <Message title="Teacher sign-in isn't set up yet">
        Google sign-in needs the Firebase web settings on the server (FIREBASE_WEB_CONFIG in Render).
      </Message>
    );
  }
  if (!user) return <SignIn auth={ready} />;

  return (
    <div className="tp-page">
      <header className="tp-header">
        <a className="rv-brand" href="/teacher" onClick={(e) => (e.preventDefault(), setMatchId(null))}>
          Zeroland <span>Teacher</span>
        </a>
        <div className="tp-user">
          {user.photo && <img src={user.photo} alt="" referrerPolicy="no-referrer" />}
          <span>
            <b>{user.name}</b>
            <small>{user.email}</small>
          </span>
          <button className="tp-link" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <nav className="tp-tabs">
        {(
          [
            ["results", "Classes & results"],
            ["questions", "Questions"],
            ["settings", "Game settings"],
            ["worlds", "Worlds"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`tp-tab ${tab === id ? "tp-tab-on" : ""}`}
            onClick={() => {
              setTab(id);
              setMatchId(null);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "questions" ? (
        <QuestionsTab key={worldId} themeId={worldId} picker={picker} />
      ) : tab === "settings" ? (
        <SettingsTab key={worldId} themeId={worldId} picker={picker} />
      ) : tab === "worlds" ? (
        <WorldsTab
          onQuestions={(id) => {
            setWorldId(id);
            setTab("questions");
          }}
        />
      ) : matchId ? (
        <MatchDetail id={matchId} onBack={() => setMatchId(null)} />
      ) : (
        <Home onOpen={setMatchId} />
      )}
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="start">
      <div className="start-card">
        <h1 className="tp-message-title">{title}</h1>
        <p className="start-note">{children}</p>
      </div>
    </div>
  );
}

function SignIn({ auth: a }: { auth: TeacherAuth }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await a.signIn(testEmail);
    } catch (e) {
      const code = String((e as { code?: string })?.code ?? "");
      if (/popup-closed|cancelled-popup/.test(code)) setError(null);
      else if (/popup-blocked/.test(code)) setError("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
      else if (/unauthorized-domain/.test(code)) setError("This website isn't allowed to use Google sign-in yet: add it under Authorized domains in Firebase.");
      else setError("Sign-in didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="start">
      <div className="start-card tp-signin">
        <img src="/icons/treasure.svg" alt="" width={56} height={56} />
        <h1>Zeroland</h1>
        <p className="start-theme">Teacher page</p>
        <p className="tp-signin-note">See your classes' results and make class codes. Any teacher can sign in with a Google account.</p>
        {a.mode === "test" ? (
          <>
            <input
              className="start-input"
              placeholder="Test sign-in: any email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              aria-label="Test email"
            />
            <button className="primary start-button" disabled={busy || !testEmail.includes("@")} onClick={() => void go()}>
              Test sign-in (local server only)
            </button>
          </>
        ) : (
          <button className="tp-google" disabled={busy} onClick={() => void go()}>
            <GoogleMark /> {busy ? "Signing in…" : "Sign in with Google"}
          </button>
        )}
        {error && <p className="start-error">{error}</p>}
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/** Signed in: earlier results to move (once), class codes, and the saved matches. */
function Home({ onOpen }: { onOpen(id: string): void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    try {
      const [m, c, list] = await Promise.all([
        call<Me>("/api/teacher/me"),
        call<{ classes: ClassInfo[] }>("/api/teacher/classes"),
        call<{ matches: MatchSummary[] }>("/api/teacher/matches"),
      ]);
      setMe(m);
      setClasses(c.classes);
      setMatches(list.matches);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = useMemo(() => new Map((classes ?? []).map((c) => [c.code, c.name])), [classes]);
  const classLabel = (m: MatchSummary) => (m.classCode ? (nameOf.get(m.classCode) ?? m.className ?? "") : "");
  const shown = (matches ?? []).filter((m) => filter === "all" || m.classCode === filter);
  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const m of matches ?? []) if (m.classCode) out.set(m.classCode, (out.get(m.classCode) ?? 0) + 1);
    return out;
  }, [matches]);

  if (error && !me) return <main className="tp-main"><p className="start-error">{error}</p></main>;
  if (!me || !classes || !matches) return <main className="tp-main tp-sub">Loading…</main>;

  return (
    <main className="tp-main">
      {me.storage === "memory" && (
        <div className="tp-warning tp-warning-box">
          Results aren't being saved permanently: Firebase isn't set up on the server, so everything here disappears when the server
          restarts or updates.
        </div>
      )}
      {me.unownedMatches > 0 && <MoveEarlier count={me.unownedMatches} onMoved={() => void load()} />}

      <Classes classes={classes} counts={counts} onChanged={() => void load()} />

      <div className="tp-title-row tp-matches-title">
        <h1>Matches</h1>
        <div className="tp-actions">
          {classes.length > 0 && (
            <select className="tp-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Class">
              <option value="all">All classes</option>
              {classes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button className="secondary" onClick={() => void load()}>
            Refresh
          </button>
        </div>
      </div>
      <p className="tp-sub">Matches played with your class codes. Results are kept for 30 days.</p>
      {error && <p className="start-error">{error}</p>}
      {shown.length === 0 ? (
        <p className="tp-empty">
          {classes.length === 0
            ? "Make a class code above, then give it to your students: the student who creates the room types it."
            : "No matches yet. Results appear here as soon as a match played with your class code ends."}
        </p>
      ) : (
        <table className="tp-table tp-matches">
          <thead>
            <tr>
              <th>When</th>
              <th>Class</th>
              <th>Room</th>
              <th>Rules</th>
              <th className="num">Players</th>
              <th>Top 3</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className="tp-clickable" onClick={() => onOpen(m.id)}>
                <td>{when(m.endedAt)}</td>
                <td>{classLabel(m) || <span className="tp-muted">Earlier match</span>}</td>
                <td className="tp-code">{m.code}</td>
                <td>{m.mode === "rush" ? <span className="tp-rush">Treasure Rush</span> : "Classic"}</td>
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

/** Class codes: make, rename, delete. */
function Classes(props: { classes: ClassInfo[]; counts: Map<string, number>; onChanged(): void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      props.onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      await call("/api/teacher/classes", "POST", { name });
      setName("");
    });
  };
  const copy = (c: ClassInfo) => {
    void navigator.clipboard?.writeText(c.shown).then(() => {
      setCopied(c.code);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  return (
    <section className="tp-classes">
      <h1>Class codes</h1>
      <p className="tp-sub">
        Give a class code to your students. The student who creates the room types it, and that match's results come to you.
      </p>
      <div className="tp-class-grid">
        {props.classes.map((c) => (
          <div key={c.code} className="tp-class-card">
            {editing === c.code ? (
              <form
                className="tp-rename"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await call(`/api/teacher/classes/${c.code}`, "PATCH", { name: editName });
                    setEditing(null);
                  });
                }}
              >
                <input className="start-input" value={editName} maxLength={40} onChange={(e) => setEditName(e.target.value)} autoFocus />
                <button className="primary" disabled={busy}>
                  Save
                </button>
                <button type="button" className="tp-link" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <div className="tp-class-name">{c.name}</div>
            )}
            <button className="tp-class-code" onClick={() => copy(c)} title="Copy the code">
              {c.shown}
              <span>{copied === c.code ? "Copied!" : "Copy"}</span>
            </button>
            <div className="tp-class-foot">
              <span>{plural(props.counts.get(c.code) ?? 0, "match", "matches")}</span>
              {deleting === c.code ? (
                <span className="tp-confirm">
                  Delete code?
                  <button className="tp-danger" disabled={busy} onClick={() => void run(() => call(`/api/teacher/classes/${c.code}`, "DELETE"))}>
                    Delete
                  </button>
                  <button className="tp-link" onClick={() => setDeleting(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="tp-class-actions">
                  <button
                    className="tp-link"
                    onClick={() => {
                      setEditing(c.code);
                      setEditName(c.name);
                    }}
                  >
                    Rename
                  </button>
                  <button className="tp-link tp-delete" onClick={() => setDeleting(c.code)}>
                    Delete
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
        <form className="tp-class-card tp-class-new" onSubmit={add}>
          <label htmlFor="tp-new-class" className="tp-class-name">
            New class code
          </label>
          <input
            id="tp-new-class"
            className="start-input"
            placeholder="Class name, e.g. Period 2"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="primary" disabled={busy || !name.trim()}>
            Make class code
          </button>
        </form>
      </div>
      {deleting && <p className="tp-sub">Deleting a code stops new rooms from using it. Matches already played with it stay here.</p>}
      {error && <p className="start-error">{error}</p>}
    </section>
  );
}

/** One time: matches saved before teacher accounts move to this teacher, with the earlier teacher password. */
function MoveEarlier({ count, onMoved }: { count: number; onMoved(): void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await call("/api/teacher/claim", "POST", { password: pw });
      onMoved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="tp-move" onSubmit={submit}>
      <div>
        <b>
          {plural(count, "earlier match", "earlier matches")} saved before teacher sign-in
        </b>
        <p>If these are yours, type the earlier teacher password to move them here. This works once, for one teacher.</p>
      </div>
      <input className="start-input" type="password" placeholder="Earlier teacher password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <button className="primary" disabled={busy || !pw}>
        Move them to my account
      </button>
      {error && <p className="start-error">{error}</p>}
    </form>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function MatchDetail(props: { id: string; onBack(): void }) {
  const { id } = props;
  const [data, setData] = useState<{ match: MatchSummary; players: PlayerResult[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    call<{ match: MatchSummary; players: PlayerResult[] }>(`/api/teacher/matches/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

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
      await call(`/api/teacher/matches/${id}`, "DELETE");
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
            {match.className ? `${match.className} · ` : ""}Room {match.code}
          </h1>
          <p className="tp-sub">
            {match.themeName} · {match.mode === "rush" ? "Treasure Rush · " : ""}{when(match.startedAt)}–{clock(match.endedAt)} · {match.playerCount} players · kept until {day(match.expiresAt)}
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
            <th className="num">{nameOf("treasure", match.typeNames)}</th>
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
                      <AttemptList attempts={p.attempts} you={false} names={match.typeNames} />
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
                  {nameOf(q.locationType, match.typeNames)} · {q.locationLabel}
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
