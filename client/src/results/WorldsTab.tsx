// Worlds: the teacher's own (build, edit, private or public), built-in ones, and other teachers' public worlds.
import { useCallback, useEffect, useState } from "react";
import { call } from "./teacherApi";
import WorldEditor from "./WorldEditor";

export interface WorldSummary {
  id: string;
  name: string;
  ownerName: string;
  visibility: "private" | "public";
  ready: boolean;
  problems: string[];
  hasBackground: boolean;
  background: string;
  updatedAt: number;
  isAdded?: boolean;
}

export interface WorldsList {
  builtIn: { id: string; name: string }[];
  mine: WorldSummary[];
  added: WorldSummary[];
  public: WorldSummary[];
}

/** "World: [Unit Circle World ▾]" for the Questions and Game settings tabs. */
export function WorldPicker({ value, onChange }: { value: string; onChange(id: string): void }) {
  const [list, setList] = useState<WorldsList | null>(null);
  useEffect(() => {
    call<WorldsList>("/api/teacher/worlds").then(setList).catch(() => setList(null));
  }, []);
  const options = list ? [...list.builtIn, ...list.mine, ...list.added] : [{ id: value, name: "…" }];
  return (
    <label className="tp-picker">
      <span>World</span>
      <select className="tp-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
            {"ownerName" in w && list?.added.some((a) => a.id === w.id) ? ` (by ${(w as WorldSummary).ownerName})` : ""}
            {"ready" in w && !(w as WorldSummary).ready ? " (not ready yet)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function WorldsTab({ onQuestions }: { onQuestions(id: string): void }) {
  const [list, setList] = useState<WorldsList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await call<WorldsList>("/api/teacher/worlds"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <WorldEditor
        id={editing}
        onClose={() => {
          setEditing(null);
          void load();
        }}
        onQuestions={() => onQuestions(editing)}
      />
    );
  }
  if (error && !list) return <main className="tp-main"><p className="start-error">{error}</p></main>;
  if (!list) return <main className="tp-main tp-sub">Loading…</main>;

  return (
    <main className="tp-main">
      <h1>Your worlds</h1>
      <p className="tp-sub">
        Build a world from your own picture: place the 12 locations and the gathering place, draw blocked areas, and name things your way.
        Then add its questions. A private world is only for your class codes; a public one can also be used by other teachers.
      </p>
      {error && <p className="start-error">{error}</p>}
      <div className="wd-grid">
        {list.mine.map((w) => (
          <div key={w.id} className="wd-card">
            <Thumb w={w} />
            <div className="wd-body">
              <div className="wd-name">{w.name}</div>
              <div className="wd-tags">
                <span className={`wd-tag ${w.visibility === "public" ? "wd-public" : ""}`}>{w.visibility === "public" ? "Public" : "Private"}</span>
                {w.ready ? <span className="wd-tag wd-ready">✓ Ready to play</span> : <span className="wd-tag wd-notready">Not ready</span>}
              </div>
              {!w.ready && <div className="wd-problem">{w.problems[0]}{w.problems.length > 1 ? ` (+${w.problems.length - 1} more)` : ""}</div>}
              <div className="wd-actions">
                <button className="secondary" onClick={() => setEditing(w.id)}>
                  Edit map
                </button>
                <button className="secondary" onClick={() => onQuestions(w.id)}>
                  Questions
                </button>
                {deleting === w.id ? (
                  <span className="tp-confirm">
                    Delete for good?
                    <button className="tp-danger" disabled={busy} onClick={() => void run(() => call(`/api/teacher/worlds/${w.id}`, "DELETE"))}>
                      Delete
                    </button>
                    <button className="tp-link" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button className="tp-link tp-delete" onClick={() => setDeleting(w.id)}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        <form
          className="wd-card wd-new"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await call<{ world: { id: string } }>("/api/teacher/worlds", "POST", { name: newName });
              setNewName("");
              setEditing(r.world.id);
            });
          }}
        >
          <div className="wd-name">New world</div>
          <input className="start-input" placeholder="World name" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="primary" disabled={busy || !newName.trim()}>
            Create and edit the map
          </button>
        </form>
      </div>

      <h2 className="wd-section">Built into Zeroland</h2>
      <div className="wd-grid">
        {list.builtIn.map((w) => (
          <div key={w.id} className="wd-card">
            <div className="wd-thumb" style={{ backgroundImage: `url(/maps/${w.id}/background.svg)` }} />
            <div className="wd-body">
              <div className="wd-name">{w.name}</div>
              <div className="wd-tags">
                <span className="wd-tag">Built in</span>
                <span className="wd-tag wd-ready">✓ Ready to play</span>
              </div>
              <div className="wd-actions">
                <button className="secondary" onClick={() => onQuestions(w.id)}>
                  Questions
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <h2 className="wd-section">Public worlds from other teachers</h2>
      <p className="tp-sub">Add one to use it with your class codes. You get your own copy of its questions to edit.</p>
      {list.public.length === 0 ? (
        <p className="tp-empty">No other teacher has shared a world yet.</p>
      ) : (
        <div className="wd-grid">
          {list.public.map((w) => (
            <div key={w.id} className="wd-card">
              <Thumb w={w} />
              <div className="wd-body">
                <div className="wd-name">{w.name}</div>
                <div className="wd-by">by {w.ownerName}</div>
                <div className="wd-actions">
                  {w.isAdded ? (
                    <>
                      <span className="wd-tag wd-ready">✓ Added</span>
                      <button className="secondary" onClick={() => onQuestions(w.id)}>
                        Questions
                      </button>
                      <button className="tp-link tp-delete" disabled={busy} onClick={() => void run(() => call(`/api/teacher/worlds/${w.id}/add`, "DELETE"))}>
                        Remove
                      </button>
                    </>
                  ) : (
                    <button className="primary" disabled={busy} onClick={() => void run(() => call(`/api/teacher/worlds/${w.id}/add`, "POST"))}>
                      Use with my classes
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function Thumb({ w }: { w: WorldSummary }) {
  return w.background ? (
    <div className="wd-thumb" style={{ backgroundImage: `url(${w.background})` }} />
  ) : (
    <div className="wd-thumb wd-thumb-empty">No picture yet</div>
  );
}
