// The teacher's own game settings: used by all their class codes (new rooms only).
// Times are entered as countdown clock times, as students see them in the game.
import { useCallback, useEffect, useState } from "react";
import { call } from "./teacherApi";
import { LEVELS, LEVEL_NAMES, mmss, nameOf, parseMmss, type ContentData, type GameSettings } from "./types";


/** The form, in what the teacher types: clock times as "m:ss", everything else as numbers. */
interface Form {
  match: string;
  startingLiving: string;
  supply: string[];
  shelter: string[];
  treasure: string[];
  suppliesPerQuestion: string;
  checkpoints: string[];
  supplyPenalty: string;
  shelterCheck: string;
  shelterPenalty: string;
  warning: string;
  teleport: string;
}

const toForm = (s: GameSettings): Form => ({
  match: mmss(s.matchSeconds),
  startingLiving: String(s.startingLiving),
  supply: s.points.supply.map(String),
  shelter: s.points.shelter.map(String),
  treasure: s.points.treasure.map(String),
  suppliesPerQuestion: String(s.suppliesPerQuestion),
  checkpoints: s.checkpointSeconds.map((c) => mmss(s.matchSeconds - c)),
  supplyPenalty: String(s.supplyPenalty),
  shelterCheck: mmss(s.matchSeconds - s.shelterCheckSeconds),
  shelterPenalty: String(s.shelterPenalty),
  warning: mmss(s.matchSeconds - s.warningSeconds),
  teleport: mmss(s.matchSeconds - s.teleportSeconds),
});

/** Back to settings (seconds played). Unreadable entries become NaN, which the server refuses with a clear message. */
function fromForm(f: Form, base: GameSettings): { settings: GameSettings; problems: string[] } {
  const problems: string[] = [];
  const match = parseMmss(f.match);
  if (match === null) problems.push("Write the match length as minutes:seconds, like 7:00.");
  const played = (clockText: string, label: string) => {
    const c = parseMmss(clockText);
    if (c === null) {
      problems.push(`Write the ${label} as a clock time, like 3:00.`);
      return NaN;
    }
    return (match ?? 0) - c;
  };
  const n = (v: string) => (/^\s*\d+\s*$/.test(v) ? Number(v) : NaN);
  return {
    problems,
    settings: {
      ...base,
      matchSeconds: match ?? NaN,
      startingLiving: n(f.startingLiving),
      points: {
        supply: f.supply.map(n) as [number, number, number],
        shelter: f.shelter.map(n) as [number, number, number],
        treasure: f.treasure.map(n) as [number, number, number],
      },
      suppliesPerQuestion: n(f.suppliesPerQuestion),
      checkpointSeconds: f.checkpoints.map((c, i) => played(c, `checkpoint ${i + 1}`)),
      supplyPenalty: n(f.supplyPenalty),
      shelterCheckSeconds: played(f.shelterCheck, "shelter check"),
      shelterPenalty: n(f.shelterPenalty),
      warningSeconds: played(f.warning, "warning"),
      teleportSeconds: played(f.teleport, "teleport"),
    },
  };
}

export default function SettingsTab({ themeId, picker }: { themeId: string; picker: React.ReactNode }) {
  const [data, setData] = useState<ContentData | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(null);
      const d = await call<ContentData>(`/api/teacher/content?theme=${encodeURIComponent(themeId)}`);
      setData(d);
      setForm(toForm(d.mine.settings ?? d.defaults.settings));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [themeId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <main className="tp-main"><p className="start-error">{error}</p></main>;
  if (!data || !form) return <main className="tp-main tp-sub">Loading…</main>;
  const orig = toForm(data.defaults.settings);
  const set = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setSaved(null);
  };
  const setIn = (key: "supply" | "shelter" | "treasure" | "checkpoints", i: number, v: string) => {
    const list = [...form[key]];
    list[i] = v;
    set({ [key]: list } as Partial<Form>);
  };

  const save = async () => {
    setBusy(true);
    setSaved(null);
    try {
      const { settings, problems: local } = fromForm(form, data.defaults.settings);
      if (local.length) return setProblems(local);
      const r = await call<{ ok: boolean; errors?: string[]; settings?: GameSettings }>("/api/teacher/content/settings", "PUT", { theme: themeId, settings });
      if (!r.ok) return setProblems(r.errors ?? ["Those settings can't be saved."]);
      setProblems([]);
      setData({ ...data, mine: { ...data.mine, settings: r.settings ?? settings } });
      setSaved("Saved. New rooms with your class codes use these settings.");
    } catch (e) {
      setProblems([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    await call(`/api/teacher/content/settings?theme=${encodeURIComponent(themeId)}`, "DELETE");
    setConfirmReset(false);
    setProblems([]);
    setSaved("Back to the original settings.");
    await load();
  };

  return (
    <main className="tp-main">
      {picker}
      <div className="tp-title-row">
        <div>
          <h1>Game settings · {data.themeName}</h1>
          <p className="tp-sub">
            Used by all your class codes, in rooms created after you save. Times are the countdown clock students see (7:00 at the start,
            0:00 at the end).
          </p>
        </div>
      </div>
      <div className="tp-status">
        {data.mine.settings ? "You're using your own settings." : "You're using the original settings."}
        {data.mine.settings &&
            (confirmReset ? (
              <span className="tp-confirm">
                Go back to the original settings?
                <button className="tp-danger" onClick={() => void reset()}>
                  Reset
                </button>
                <button className="tp-link" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button className="tp-link tp-delete" onClick={() => setConfirmReset(true)}>
                Reset to original
              </button>
            ))}
      </div>

      <div className="se-grid">
        <section className="se-card">
          <h2>Match</h2>
          <Clock label="Match length" value={form.match} original={orig.match} onChange={(v) => set({ match: v })} note="minutes:seconds" />
          <Num label="Starting living points" value={form.startingLiving} original={orig.startingLiving} onChange={(v) => set({ startingLiving: v })} />
        </section>

        <section className="se-card se-wide">
          <h2>Points for a correct answer</h2>
          <table className="se-points">
            <thead>
              <tr>
                <th />
                {LEVELS.map((l) => (
                  <th key={l}>{LEVEL_NAMES[l]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["supply", `${nameOf("food", data.names)} & ${nameOf("water", data.names).toLowerCase()} (living)`],
                  ["shelter", `${nameOf("shelter", data.names)} (living)`],
                  ["treasure", nameOf("treasure", data.names)],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <th>{label}</th>
                  {[0, 1, 2].map((i) => (
                    <td key={i}>
                      <input className="start-input" inputMode="numeric" value={form[key][i]} onChange={(e) => setIn(key, i, e.target.value)} />
                      {form[key][i].trim() !== orig[key][i] && <small>Original: {orig[key][i]}</small>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Num label={`Supplies per correct ${nameOf("food", data.names).toLowerCase()} or ${nameOf("water", data.names).toLowerCase()} answer`} value={form.suppliesPerQuestion} original={orig.suppliesPerQuestion} onChange={(v) => set({ suppliesPerQuestion: v })} />
        </section>

        <section className="se-card">
          <h2>Checkpoints</h2>
          <p className="se-note">At each checkpoint every player uses 1 supply, or loses the supply penalty without one.</p>
          {[0, 1, 2].map((i) => (
            <Clock key={i} label={`Checkpoint ${i + 1}`} value={form.checkpoints[i]} original={orig.checkpoints[i]} onChange={(v) => setIn("checkpoints", i, v)} />
          ))}
          <Num label="Supply penalty (living points)" value={form.supplyPenalty} original={orig.supplyPenalty} onChange={(v) => set({ supplyPenalty: v })} />
        </section>

        <section className="se-card">
          <h2>{nameOf("shelter", data.names)}</h2>
          <p className="se-note">Players who never found {nameOf("shelter", data.names).toLowerCase()} lose the penalty at this check.</p>
          <Clock label={`${nameOf("shelter", data.names)} check`} value={form.shelterCheck} original={orig.shelterCheck} onChange={(v) => set({ shelterCheck: v })} />
          <Num label={`${nameOf("shelter", data.names)} penalty (living points)`} value={form.shelterPenalty} original={orig.shelterPenalty} onChange={(v) => set({ shelterPenalty: v })} />
        </section>

        <section className="se-card">
          <h2>Ending</h2>
          <p className="se-note">At the warning, no new questions; at the teleport, everyone goes to the {data.gatheringName} and the ceremony starts.</p>
          <Clock label="Warning" value={form.warning} original={orig.warning} onChange={(v) => set({ warning: v })} />
          <Clock label="Teleport" value={form.teleport} original={orig.teleport} onChange={(v) => set({ teleport: v })} />
        </section>
      </div>

      {problems.length > 0 && (
        <ul className="qe-problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {saved && <p className="tp-notice">{saved}</p>}
      <div className="se-foot">
        <button className="secondary" onClick={() => setForm(toForm(data.mine.settings ?? data.defaults.settings))}>
          Undo changes
        </button>
        <button className="primary" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </main>
  );
}

function Num(p: { value: string; onChange(v: string): void; original: string; label: string }) {
  return (
    <label className="se-field">
      <span>{p.label}</span>
      <input className="start-input" inputMode="numeric" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
      {p.value.trim() !== p.original && <small>Original: {p.original}</small>}
    </label>
  );
}

function Clock(p: { value: string; onChange(v: string): void; original: string; label: string; note?: string }) {
  return (
    <label className="se-field">
      <span>{p.label}</span>
      <input className="start-input se-clock" value={p.value} placeholder="m:ss" onChange={(e) => p.onChange(e.target.value)} />
      {p.value.trim() !== p.original ? <small>Original: {p.original}</small> : p.note ? <small>{p.note}</small> : null}
    </label>
  );
}
