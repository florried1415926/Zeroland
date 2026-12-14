// The list of questions a student attempted in one match, with their answer, the correct answer and the
// explanation. Used on the student's review page and in the teacher's view of one student.
import { LEVEL_NAMES, TYPE_ICON, nameOf, type Attempt } from "./types";
import { figureSrc } from "../figure";

export default function AttemptList({ attempts, you, names }: { attempts: Attempt[]; you: boolean; names?: Record<string, string> | null }) {
  if (attempts.length === 0) {
    return <p className="rv-empty">{you ? "You didn't answer any questions in this match." : "No questions answered in this match."}</p>;
  }
  return (
    <ol className="rv-list">
      {attempts.map((a) => (
        <AttemptCard key={a.n} a={a} you={you} names={names} />
      ))}
    </ol>
  );
}

function AttemptCard({ a, you, names }: { a: Attempt; you: boolean; names?: Record<string, string> | null }) {
  const state = a.correct === null ? "open" : a.correct ? "right" : "wrong";
  const minute = `${Math.floor(a.atSeconds / 60)}:${String(a.atSeconds % 60).padStart(2, "0")}`;
  return (
    <li className={`rv-card rv-${state}`}>
      <div className="rv-head">
        <span className="rv-n">{a.n}</span>
        <span className="rv-where">
          {names?.[a.locationType] ? "" : (TYPE_ICON[a.locationType] ?? "")} {nameOf(a.locationType, names)} · {a.locationLabel}
        </span>
        <span className={`rv-level rv-level-${a.level}`}>{LEVEL_NAMES[a.level]}</span>
        <span className="rv-time" title="Time into the match">
          {minute}
        </span>
        <span className="rv-verdict">
          {state === "right" && <>✓ Correct{a.reward ? ` · ${a.reward}` : ""}</>}
          {state === "wrong" && <>✗ Not quite</>}
          {state === "open" && <>⏱ Not finished</>}
        </span>
      </div>
      <div className="rv-question">{a.text}</div>
      {a.code && <pre className="rv-code">{a.code}</pre>}
      {a.figure && <img className="rv-figure" src={figureSrc(a.figure)} alt="The drawing that came with this question" />}

      {state === "open" ? (
        <p className="rv-note">Time ran out before {you ? "you" : "they"} answered, so this question was cancelled.</p>
      ) : (
        <>
          {a.kind === "choice" && a.choices ? (
            <ul className="rv-choices">
              {a.choices.map((c) => {
                const picked = c === a.given;
                const right = c === a.correctAnswer;
                return (
                  <li key={c} className={`${right ? "rv-choice-right" : ""} ${picked && !right ? "rv-choice-wrong" : ""}`}>
                    <span className="rv-choice-mark">{right ? "✓" : picked ? "✗" : ""}</span>
                    {c}
                    {picked && <span className="rv-choice-tag">{you ? "your answer" : "their answer"}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rv-answers">
              <div>
                <span className="rv-label">{you ? "Your answer" : "Their answer"}</span>
                <span className={`rv-value ${a.correct ? "rv-value-right" : "rv-value-wrong"}`}>{a.given || "—"}</span>
              </div>
              {!a.correct && (
                <div>
                  <span className="rv-label">Correct answer</span>
                  <span className="rv-value rv-value-right">{a.correctAnswer}</span>
                </div>
              )}
            </div>
          )}
          {a.explanation && (
            <div className="rv-explain">
              <span className="rv-label">Explanation</span> {a.explanation}
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** "Fundamental 2/3 · Medium 1/2 · Hard 0/0" as chips */
export function LevelChips({ levels }: { levels: Record<string, { attempted: number; correct: number }> }) {
  return (
    <div className="rv-chips">
      {(["fundamental", "medium", "hard"] as const).map((l) => (
        <span key={l} className={`rv-chip rv-level-${l}`}>
          <b>{LEVEL_NAMES[l]}</b> {levels[l].correct} of {levels[l].attempted} correct
        </span>
      ))}
    </div>
  );
}
