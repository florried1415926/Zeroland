import { useEffect, useState } from "react";
import type { QuestionMsg, ResultMsg } from "../../../shared/protocol";
import MathInput from "./MathInput";

const TYPE_NAMES = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" } as const;
const LEVEL_NAMES = { fundamental: "Fundamental", medium: "Medium", hard: "Hard" } as const;

export interface QuestionModalProps {
  question: QuestionMsg;
  result: ResultMsg | null;
  invalid: string | null;
  waiting: boolean;
  onChoice(index: number): void;
  onText(text: string): void;
  onNext(): void; // open the next question at this location
  onClose(): void;
  /** False during the return period: no new questions. */
  allowNext?: boolean;
}

export default function QuestionModal(props: QuestionModalProps) {
  const { question: q, result } = props;
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<number | null>(null);

  // A new question starts with an empty answer.
  useEffect(() => {
    setText("");
    setPicked(null);
  }, [q]);

  // Number keys 1–4 pick a choice; Escape goes back to the map.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") props.onClose();
      if (!result && q.kind === "choice" && !props.waiting && /^[1-4]$/.test(e.key) && !(e.target instanceof HTMLInputElement)) {
        const i = Number(e.key) - 1;
        if (q.choices && i < q.choices.length) {
          setPicked(i);
          props.onChoice(i);
        }
      }
      if (result && e.key === "Enter") {
        if (result.nextLevel && props.allowNext !== false) props.onNext();
        else props.onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const treasure = q.type === "treasure";

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Question">
      <div className={`modal ${treasure ? "modal-treasure" : ""}`}>
        <div className="modal-head">
          <img src={`/icons/${q.type}.svg`} alt="" width={44} height={44} />
          <div>
            <div className="modal-where">
              {TYPE_NAMES[q.type]} at {q.locationLabel}
            </div>
            <div className="modal-level">
              <span className={`level-chip level-${q.level}`}>{LEVEL_NAMES[q.level]}</span>
              <span className="modal-reward">{q.reward}</span>
            </div>
          </div>
          <button className="modal-x" onClick={props.onClose} aria-label="Back to the map">
            ✕
          </button>
        </div>

        {!result && (
          <>
            {q.isRetry && <div className="retry-note">Here's a different question at the same level.</div>}
            <div className="question-text">{q.text}</div>
            {q.kind === "choice" && q.choices && (
              <div className="choices">
                {q.choices.map((c, i) => (
                  <button
                    key={i}
                    className={`choice ${picked === i ? "choice-picked" : ""}`}
                    disabled={props.waiting}
                    onClick={() => {
                      setPicked(i);
                      props.onChoice(i);
                    }}
                  >
                    <span className="choice-key">{i + 1}</span>
                    {c}
                  </button>
                ))}
              </div>
            )}
            {q.kind === "math" && (
              <>
                <MathInput value={text} onChange={setText} onSubmit={() => text.trim() && props.onText(text)} disabled={props.waiting} />
                {props.invalid && <div className="invalid">{props.invalid}</div>}
                <button className="primary" disabled={props.waiting || !text.trim()} onClick={() => props.onText(text)}>
                  Submit answer
                </button>
              </>
            )}
          </>
        )}

        {result?.correct && (
          <div className="result result-ok">
            <div className="result-title">Correct!</div>
            <div className="result-reward">{result.reward}</div>
            {result.locationDone && <div className="result-note">You've answered all three questions here.</div>}
          </div>
        )}
        {result && !result.correct && (
          <div className="result result-wrong">
            <div className="result-title">Not quite.</div>
            <div className="result-answer">
              Correct answer: <strong>{result.correctAnswer}</strong>
            </div>
            <div className="result-explain">{result.explanation}</div>
          </div>
        )}
        {result && (
          <div className="modal-actions">
            {result.nextLevel && props.allowNext !== false && (
              <button className="primary" onClick={props.onNext} autoFocus>
                {result.correct ? `Next question (${LEVEL_NAMES[result.nextLevel]})` : "Try another question"}
              </button>
            )}
            <button className="secondary" onClick={props.onClose} autoFocus={!result.nextLevel || props.allowNext === false}>
              Back to the map
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
