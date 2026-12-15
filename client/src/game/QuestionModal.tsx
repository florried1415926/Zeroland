import { useEffect, useState } from "react";
import type { QuestionMsg, ResultMsg } from "../../../shared/protocol";
import MathInput from "./MathInput";
import { figureSrc } from "../figure";

/** In a question with code, answers like "for (int i = 1; i <= 3; i++)" or "0 1 2 3" are shown in the code font;
 *  answers that read as a sentence ("It prints 0 forever", "Nothing") stay in the normal font. */
export const looksLikeCode = (choice: string) => !/^[A-Z][a-z]+\b/.test(choice.trim());
const isCodeChoice = (q: { code?: string }, c: string) => (!!q.code || /[;{}]/.test(c)) && looksLikeCode(c);
/** One answer per row when a code answer is a long line (e.g. a whole for-loop header), so it never breaks mid-line. */
const wideChoices = (q: { code?: string; choices?: string[] }) =>
  !!q.choices && q.choices.some((c) => isCodeChoice(q, c) && c.split("\n").some((line) => line.length > 18));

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
  /** The world's name and icon for this location type (e.g. "Gold", "gold") */
  typeLabel: string;
  icon: string;
}

/** Treasure Rush: seconds left to answer before the resource drops back for the others. */
function useHoldLeft(q: QuestionMsg, answered: boolean) {
  const [left, setLeft] = useState(q.holdSeconds ?? 0);
  useEffect(() => {
    if (!q.holdSeconds) return;
    const until = Date.now() + q.holdSeconds * 1000;
    setLeft(q.holdSeconds);
    const timer = window.setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [q]);
  return q.holdSeconds && !answered ? left : null;
}

export default function QuestionModal(props: QuestionModalProps) {
  const { question: q, result } = props;
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const rush = !!q.holdSeconds;
  const holdLeft = useHoldLeft(q, !!result);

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
          <img src={`/icons/${props.icon}.svg`} alt="" width={44} height={44} />
          <div>
            <div className="modal-where">{rush ? props.typeLabel : `${props.typeLabel} at ${q.locationLabel}`}</div>
            <div className="modal-level">
              <span className={`level-chip level-${q.level}`}>{LEVEL_NAMES[q.level]}</span>
              <span className="modal-reward">{q.reward}</span>
            </div>
          </div>
          {holdLeft !== null && (
            <div className={`hold-timer ${holdLeft <= 20 ? "hold-timer-low" : ""}`} title="Time left before it drops back for the others">
              {Math.floor(holdLeft / 60)}:{String(holdLeft % 60).padStart(2, "0")}
            </div>
          )}
          <button
            className="modal-x"
            onClick={props.onClose}
            aria-label={rush && !result ? "Give it up and go back to the map" : "Back to the map"}
            title={rush && !result ? "Give it up (you can't come back to it)" : undefined}
          >
            ✕
          </button>
        </div>

        {!result && (
          <>
            {q.isRetry && <div className="retry-note">Here's a different question at the same level.</div>}
            {rush && <div className="rush-note">One try only. Closing this question gives it up, and it goes back to the others.</div>}
            <div className="question-text">{q.text}</div>
            {q.code && <pre className="question-code">{q.code}</pre>}
            {q.figure && <img className="question-figure" src={figureSrc(q.figure)} alt="A drawing for this question" />}
            {q.kind === "choice" && q.choices && (
              <div className={`choices ${wideChoices(q) ? "choices-wide" : ""}`}>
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
                    {isCodeChoice(q, c) ? <code className="choice-code">{c}</code> : c}
                  </button>
                ))}
              </div>
            )}
            {q.kind === "text" && (
              <form
                className="text-answer"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim()) props.onText(text);
                }}
              >
                <input
                  className="start-input text-answer-input"
                  value={text}
                  maxLength={200}
                  autoFocus
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="Type your answer"
                  onChange={(e) => setText(e.target.value)}
                  disabled={props.waiting}
                  aria-label="Your answer"
                />
                {props.invalid && <div className="invalid">{props.invalid}</div>}
                <button className="primary" disabled={props.waiting || !text.trim()}>
                  Submit answer
                </button>
              </form>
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
            {result.note && <div className="result-note">{result.note}</div>}
          </div>
        )}
        {result && !result.correct && (
          <div className="result result-wrong">
            {q.figure && <img className="question-figure result-figure" src={figureSrc(q.figure)} alt="The drawing for this question" />}
            <div className="result-title">Not quite.</div>
            <div className="result-answer">
              Correct answer: <strong>{result.correctAnswer}</strong>
            </div>
            <div className="result-explain">{result.explanation}</div>
            {result.note && <div className="result-note">{result.note}</div>}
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
