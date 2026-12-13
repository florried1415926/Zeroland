// The teacher's own questions: one set, used by all their class codes (new rooms only).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { call } from "./teacherApi";
import { mergeQuestions, questionsToCsv, readCsvQuestions, locationLabel, type ImportRow } from "./questionCsv";
import {
  BACKUP_NAMES, LEVELS, LEVEL_NAMES, TYPE_ICON, TYPE_NAME,
  type CheckResult, type ContentData, type Level, type Question, type QuestionCheck,
} from "./types";

const THEME = "unit-circle";
const sameQuestion = (a?: Question, b?: Question) =>
  !!a && !!b && a.slot === b.slot && a.level === b.level && a.kind === b.kind && a.text === b.text && a.answer === b.answer &&
  a.explanation === b.explanation && JSON.stringify(a.choices ?? []) === JSON.stringify(b.choices ?? []);

export default function QuestionsTab() {
  const [data, setData] = useState<ContentData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Map<string, QuestionCheck>>(new Map());
  const [editing, setEditing] = useState<{ q: Question; isNew: boolean } | null>(null);
  const [importing, setImporting] = useState<{ fileName: string; rows: ImportRow[]; merged: Question[]; status: Map<string, string>; result: CheckResult } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const questions = useMemo(() => data?.mine.questions ?? data?.defaults.questions ?? [], [data]);
  const defaultsById = useMemo(() => new Map((data?.defaults.questions ?? []).map((q) => [q.id, q])), [data]);

  const load = useCallback(async () => {
    try {
      const d = await call<ContentData>(`/api/teacher/content?theme=${THEME}`);
      setData(d);
      const r = await call<CheckResult>("/api/teacher/content/questions/check", "POST", { theme: THEME, questions: d.mine.questions ?? d.defaults.questions });
      setChecks(new Map(r.checks.map((c) => [c.id, c])));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** Saves a whole set; returns the check result (ok false = nothing saved). */
  const saveSet = async (list: Question[]): Promise<CheckResult> => {
    const r = await call<CheckResult>("/api/teacher/content/questions", "PUT", { theme: THEME, questions: list });
    if (r.ok) {
      setData((d) => (d ? { ...d, mine: { ...d.mine, questions: r.questions, updatedAt: Date.now() } } : d));
      setChecks(new Map(r.checks.map((c) => [c.id, c])));
    }
    return r;
  };

  const removeBackup = async (q: Question) => {
    const r = await saveSet(questions.filter((x) => x.id !== q.id));
    setNotice(r.ok ? `Deleted ${q.id}.` : r.setErrors.join(" "));
  };

  const resetAll = async () => {
    await call(`/api/teacher/content/questions?theme=${THEME}`, "DELETE");
    setConfirmReset(false);
    setNotice("All questions are back to the originals.");
    await load();
  };

  const download = () => {
    if (!data) return;
    const csv = questionsToCsv(questions, data.locations, data.mine.settings ?? data.defaults.settings);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `Zeroland ${data.themeName} questions.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const upload = async (file: File) => {
    if (!data) return;
    setNotice(null);
    const text = await file.text();
    const { rows, problem } = readCsvQuestions(text, data.locations);
    if (problem) return setNotice(problem);
    const uploaded = rows.flatMap((r) => (r.question ? [r.question] : []));
    const { questions: merged, status } = mergeQuestions(questions, uploaded);
    const result = await call<CheckResult>("/api/teacher/content/questions/check", "POST", { theme: THEME, questions: merged });
    setImporting({ fileName: file.name, rows, merged, status, result });
  };

  if (error) return <main className="tp-main"><p className="start-error">{error}</p></main>;
  if (!data) return <main className="tp-main tp-sub">Loading…</main>;

  const edited = data.mine.questions ? questions.filter((q) => defaultsById.has(q.id) && !sameQuestion(q, defaultsById.get(q.id))).length : 0;
  const added = questions.filter((q) => !defaultsById.has(q.id)).length;
  const warningCount = [...checks.values()].filter((c) => c.warnings.length).length;
  const byLevel = (slot: string, level: Level) => questions.filter((q) => q.slot === slot && q.level === level);
  const nextBackupId = () => {
    for (let n = 1; ; n++) {
      const id = `T-B${String(n).padStart(2, "0")}`;
      if (!questions.some((q) => q.id === id)) return id;
    }
  };

  return (
    <main className="tp-main">
      <div className="tp-title-row">
        <div>
          <h1>Questions · {data.themeName}</h1>
          <p className="tp-sub">
            Your questions are used by all your class codes. Changes apply to rooms created after you save; a match already running
            keeps its questions.
          </p>
        </div>
        <div className="tp-actions">
          <button className="secondary" onClick={download}>
            Download spreadsheet (CSV)
          </button>
          <button className="secondary" onClick={() => fileRef.current?.click()}>
            Upload spreadsheet (CSV)
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </div>
      </div>

      <div className="tp-status">
        {data.mine.questions ? (
          <>
            You've edited <b>{edited}</b> of the original questions
            {added > 0 && (
              <>
                {" "}
                and added <b>{added}</b> backup{added === 1 ? "" : "s"}
              </>
            )}
            .
          </>
        ) : (
          <>You're using the original {data.defaults.questions.length} approved questions. Edit any of them to make your own copy.</>
        )}
        {warningCount > 0 && <span className="tp-warn-count"> ⚠ {warningCount} with a warning</span>}
        {data.mine.questions &&
          (confirmReset ? (
            <span className="tp-confirm">
              Put every question back to the original?
              <button className="tp-danger" onClick={() => void resetAll()}>
                Reset all
              </button>
              <button className="tp-link" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button className="tp-link tp-delete" onClick={() => setConfirmReset(true)}>
              Reset all to original
            </button>
          ))}
      </div>
      {notice && <p className="tp-notice">{notice}</p>}

      <div className="qe-grid">
        {data.locations.map((l) => (
          <section key={l.id} className="qe-loc">
            <h2>
              {TYPE_ICON[l.type]} {TYPE_NAME[l.type]} · <span className="qe-angle">{l.label}</span>
            </h2>
            {LEVELS.map((lv) =>
              byLevel(l.id, lv).map((q) => (
                <QuestionRow key={q.id} q={q} check={checks.get(q.id)} edited={!!data.mine.questions && !sameQuestion(q, defaultsById.get(q.id))} onEdit={() => setEditing({ q, isNew: false })} />
              )),
            )}
          </section>
        ))}
      </div>

      {(["backup-living", "backup-treasure"] as const).map((pool) => (
        <section key={pool} className="qe-backups">
          <h2>{BACKUP_NAMES[pool]}</h2>
          <p className="tp-sub">
            Used after a wrong answer, at the same level. Keep at least {data.minBackups} per level. A backup is never asked at a location
            whose angle is in its question or answer.
          </p>
          <div className="qe-backup-levels">
            {LEVELS.map((lv) => {
              const list = byLevel(pool, lv);
              return (
                <div key={lv} className="qe-loc">
                  <h3>
                    <span className={`rv-level rv-level-${lv}`}>{LEVEL_NAMES[lv]}</span> {list.length} backups
                  </h3>
                  {list.map((q) => (
                    <QuestionRow
                      key={q.id}
                      q={q}
                      check={checks.get(q.id)}
                      edited={!!data.mine.questions && !sameQuestion(q, defaultsById.get(q.id))}
                      onEdit={() => setEditing({ q, isNew: false })}
                      onDelete={list.length > data.minBackups ? () => void removeBackup(q) : undefined}
                      hideLevel
                    />
                  ))}
                  <button
                    className="tp-link qe-add"
                    onClick={() =>
                      setEditing({
                        q: { id: nextBackupId(), slot: pool, level: lv, kind: "choice", text: "", choices: ["", "", "", ""], answer: "", explanation: "" },
                        isNew: true,
                      })
                    }
                  >
                    + Add a {lv} backup
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {editing && (
        <EditDialog
          data={data}
          start={editing.q}
          isNew={editing.isNew}
          original={defaultsById.get(editing.q.id)}
          current={questions}
          onClose={() => setEditing(null)}
          onSave={async (list) => {
            const r = await saveSet(list);
            if (r.ok) {
              setEditing(null);
              setNotice(`Saved ${editing.q.id}. New rooms with your class codes use it.`);
            }
            return r;
          }}
        />
      )}

      {importing && (
        <ImportDialog
          data={data}
          {...importing}
          onClose={() => setImporting(null)}
          onConfirm={async () => {
            const r = await saveSet(importing.merged);
            if (r.ok) {
              setImporting(null);
              setNotice(`Uploaded ${importing.fileName}: your questions are saved.`);
            } else setImporting({ ...importing, result: r });
          }}
        />
      )}
    </main>
  );
}

function QuestionRow(props: { q: Question; check?: QuestionCheck; edited: boolean; onEdit(): void; onDelete?(): void; hideLevel?: boolean }) {
  const { q, check } = props;
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="qe-row">
      {!props.hideLevel && <span className={`rv-level rv-level-${q.level}`}>{LEVEL_NAMES[q.level]}</span>}
      <div className="qe-text">
        <div>{q.text}</div>
        <small>
          {q.kind === "choice" ? "Multiple choice" : "Exact math"} · Answer: <b>{q.kind === "choice" ? q.choices?.[0] : q.answer}</b>
          {props.edited && <span className="qe-edited">Edited</span>}
          {check?.warnings.length ? <span className="qe-warn" title={check.warnings.join(" ")}>⚠ {check.warnings[0]}</span> : null}
        </small>
      </div>
      <div className="qe-row-actions">
        <button className="tp-link" onClick={props.onEdit}>
          Edit
        </button>
        {props.onDelete &&
          (confirm ? (
            <>
              <button className="tp-danger" onClick={props.onDelete}>
                Delete
              </button>
              <button className="tp-link" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <button className="tp-link tp-delete" onClick={() => setConfirm(true)}>
              Delete
            </button>
          ))}
      </div>
    </div>
  );
}

function EditDialog(props: {
  data: ContentData;
  start: Question;
  isNew: boolean;
  original?: Question;
  current: Question[];
  onClose(): void;
  onSave(list: Question[]): Promise<CheckResult>;
}) {
  const { data, start } = props;
  const [q, setQ] = useState<Question>(() => ({ ...start, choices: start.choices ?? [start.answer, "", "", ""] }));
  const [problems, setProblems] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [warned, setWarned] = useState(false);
  const [busy, setBusy] = useState(false);
  const where = locationLabel(q.slot, data.locations);
  const loc = data.locations.find((l) => l.id === q.slot);
  const settings = data.mine.settings ?? data.defaults.settings;

  const set = (patch: Partial<Question>) => {
    setQ((x) => ({ ...x, ...patch }));
    setWarned(false);
  };
  const setChoice = (i: number, v: string) => {
    const c = [...(q.choices ?? ["", "", "", ""])];
    c[i] = v;
    set({ choices: c });
  };
  const built = (): Question => {
    const out: Question = { id: q.id, slot: q.slot, level: q.level, kind: q.kind, text: q.text, answer: q.answer, explanation: q.explanation };
    if (q.kind === "choice") {
      out.choices = q.choices ?? ["", "", "", ""];
      out.answer = out.choices[0];
    }
    return out;
  };
  const listWith = (item: Question) => (props.isNew ? [...props.current, item] : props.current.map((x) => (x.id === item.id ? item : x)));

  const save = async () => {
    setBusy(true);
    try {
      const list = listWith(built());
      const checked = await call<CheckResult>("/api/teacher/content/questions/check", "POST", { theme: data.themeId, questions: list });
      const mine = checked.checks.find((c) => c.id === q.id);
      const errs = [...(mine?.errors ?? []), ...checked.setErrors];
      setProblems(errs);
      setWarnings(mine?.warnings ?? []);
      if (errs.length) return;
      if (mine?.warnings.length && !warned) {
        setWarned(true);
        return;
      }
      const r = await props.onSave(list);
      if (!r.ok) setProblems([...(r.checks.find((c) => c.id === q.id)?.errors ?? []), ...r.setErrors]);
    } catch (e) {
      setProblems([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  };

  const reward = loc ? pointsFor(loc.type, q.level, settings) : "Same as the question it replaces";
  return (
    <div className="qe-overlay" role="dialog" aria-modal="true">
      <div className="qe-dialog">
        <div className="qe-dialog-head">
          <div>
            <div className="qe-where">
              {where} · <span className={`rv-level rv-level-${q.level}`}>{LEVEL_NAMES[q.level]}</span> · {q.id}
            </div>
            <div className="tp-sub">Correct answer earns: {reward}</div>
          </div>
          <button className="tp-link" onClick={props.onClose}>
            Close
          </button>
        </div>
        {loc && <p className="qe-rule">Don't ask about {loc.label} (or an angle in the same spot): it's this location's own angle.</p>}

        <label className="qe-label">Answer type</label>
        <div className="qe-kind">
          {(["choice", "math"] as const).map((k) => (
            <button key={k} className={`theme-card ${q.kind === k ? "theme-card-on" : ""}`} onClick={() => set({ kind: k })}>
              {k === "choice" ? "Multiple choice" : "Exact math (typed)"}
            </button>
          ))}
        </div>

        <label className="qe-label" htmlFor="qe-text">
          Question
        </label>
        <textarea id="qe-text" className="start-input qe-textarea" rows={2} maxLength={300} value={q.text} onChange={(e) => set({ text: e.target.value })} />

        {q.kind === "choice" ? (
          <div className="qe-choices">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <label className="qe-label">{i === 0 ? "Correct answer" : `Wrong choice ${i}`}</label>
                <input className={`start-input ${i === 0 ? "qe-correct" : ""}`} maxLength={60} value={q.choices?.[i] ?? ""} onChange={(e) => setChoice(i, e.target.value)} />
              </div>
            ))}
            <p className="qe-hint">Students see the four choices in a random order.</p>
          </div>
        ) : (
          <div>
            <label className="qe-label" htmlFor="qe-answer">
              Exact answer
            </label>
            <input id="qe-answer" className="start-input qe-correct" maxLength={60} value={q.answer} onChange={(e) => set({ answer: e.target.value })} />
            <p className="qe-hint">
              Use π, √ and ° (or pi, sqrt, deg), fractions and brackets, no decimals: for example −√3/2, 5π/6, 2√3/3 or 270°. Students may
              type any equal form (√3/2, sqrt(3)/2…).
            </p>
          </div>
        )}

        <label className="qe-label" htmlFor="qe-explain">
          Explanation <span>(students see it after a wrong answer and in their review)</span>
        </label>
        <textarea id="qe-explain" className="start-input qe-textarea" rows={3} maxLength={600} value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} />

        {problems.length > 0 && (
          <ul className="qe-problems">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {warned && warnings.length > 0 && (
          <div className="qe-warnings">
            {warnings.map((w) => (
              <p key={w}>⚠ {w}</p>
            ))}
            <p>Change the question, or click Save again to keep it anyway.</p>
          </div>
        )}

        <div className="qe-dialog-foot">
          {!props.isNew && props.original && !sameQuestion(built(), props.original) && (
            <button className="tp-link" onClick={() => setQ({ ...props.original!, choices: props.original!.choices ?? [props.original!.answer, "", "", ""] })}>
              Reset to original
            </button>
          )}
          <span className="qe-spacer" />
          <button className="secondary" onClick={props.onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy} onClick={() => void save()}>
            {busy ? "Checking…" : warned && warnings.length ? "Save anyway" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function pointsFor(type: string, level: Level, s: ContentData["defaults"]["settings"]) {
  const i = LEVELS.indexOf(level);
  if (type === "treasure") return `+${s.points.treasure[i]} treasure`;
  if (type === "shelter") return `${s.points.shelter[i] ? `+${s.points.shelter[i]} living` : "0 points"}${i === 0 ? ", and shelter for the whole match" : ""}`;
  return `${s.points.supply[i] ? `+${s.points.supply[i]} living` : "0 points"}, +${s.suppliesPerQuestion} supply`;
}

function ImportDialog(props: {
  data: ContentData;
  fileName: string;
  rows: ImportRow[];
  merged: Question[];
  status: Map<string, string>;
  result: CheckResult;
  onClose(): void;
  onConfirm(): Promise<void>;
}) {
  const { data, rows, result, status } = props;
  const [busy, setBusy] = useState(false);
  const byId = new Map(result.checks.map((c) => [c.id, c]));
  const unreadable = rows.filter((r) => r.problem);
  const changed = rows.filter((r) => r.question && status.get(r.question.id) !== "same");
  const errorCount = result.setErrors.length + result.checks.filter((c) => c.errors.length).length + unreadable.length;
  return (
    <div className="qe-overlay" role="dialog" aria-modal="true">
      <div className="qe-dialog qe-import">
        <div className="qe-dialog-head">
          <div>
            <div className="qe-where">Upload {props.fileName}</div>
            <div className="tp-sub">
              {rows.length} rows read · {changed.length} new or changed · {rows.length - changed.length - unreadable.length} the same
            </div>
          </div>
          <button className="tp-link" onClick={props.onClose}>
            Close
          </button>
        </div>
        {errorCount > 0 ? (
          <p className="qe-problems-title">Fix these in the spreadsheet and upload it again. Nothing has been saved.</p>
        ) : (
          <p className="tp-sub">Nothing is saved until you click Save these questions. Questions not in the file stay as they are.</p>
        )}
        {(result.setErrors.length > 0 || unreadable.length > 0) && (
          <ul className="qe-problems">
            {unreadable.map((r) => (
              <li key={r.line}>
                Row {r.line}: {r.problem}
              </li>
            ))}
            {result.setErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="qe-import-list">
          <table className="tp-table">
            <thead>
              <tr>
                <th>Row</th>
                <th>ID</th>
                <th>Where</th>
                <th>Question</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((r) => r.question)
                .map((r) => {
                  const q = r.question!;
                  const c = byId.get(q.id);
                  const st = status.get(q.id);
                  return (
                    <tr key={r.line} className={c?.errors.length ? "qe-bad-row" : st === "same" ? "qe-same-row" : ""}>
                      <td>{r.line}</td>
                      <td>{q.id}</td>
                      <td>
                        {locationLabel(q.slot, data.locations)} · {LEVEL_NAMES[q.level]}
                      </td>
                      <td>
                        {q.text}
                        {c?.errors.map((e) => (
                          <div key={e} className="qe-row-error">
                            ✗ {e}
                          </div>
                        ))}
                        {c?.warnings.map((w) => (
                          <div key={w} className="qe-row-warning">
                            ⚠ {w}
                          </div>
                        ))}
                      </td>
                      <td>{st === "new" ? "New" : st === "changed" ? "Changed" : "Same"}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <div className="qe-dialog-foot">
          <span className="qe-spacer" />
          <button className="secondary" onClick={props.onClose}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={busy || errorCount > 0 || changed.length === 0}
            onClick={async () => {
              setBusy(true);
              await props.onConfirm();
              setBusy(false);
            }}
          >
            Save these questions
          </button>
        </div>
      </div>
    </div>
  );
}
