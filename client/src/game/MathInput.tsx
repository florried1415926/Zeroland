import { useRef } from "react";

// A text box for exact answers, with buttons for the symbols that are hard to type.
// Typing "pi", "sqrt" or "deg" turns into π, √ or ° as you type.

const KEYS = ["π", "√", "°", "/", "(", ")", "−"];

function tidy(s: string) {
  return s.replace(/pi/gi, "π").replace(/sqrt/gi, "√").replace(/deg/gi, "°");
}

export default function MathInput(props: { value: string; onChange: (v: string) => void; onSubmit: () => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);

  function insert(sym: string) {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart ?? props.value.length;
    const end = el.selectionEnd ?? start;
    const next = props.value.slice(0, start) + sym + props.value.slice(end);
    props.onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + sym.length, start + sym.length);
    });
  }

  function backspace() {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart ?? props.value.length;
    const end = el.selectionEnd ?? start;
    if (start === end && start === 0) return;
    const from = start === end ? start - 1 : start;
    props.onChange(props.value.slice(0, from) + props.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from, from);
    });
  }

  return (
    <div className="math-input">
      <input
        ref={ref}
        autoFocus
        className="math-field"
        value={props.value}
        disabled={props.disabled}
        placeholder="Type your answer, e.g. √3/2"
        onChange={(e) => props.onChange(tidy(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") props.onSubmit();
        }}
        aria-label="Your answer"
        spellCheck={false}
        autoComplete="off"
      />
      <div className="math-keys">
        {KEYS.map((k) => (
          <button key={k} type="button" className="math-key" onClick={() => insert(k)} disabled={props.disabled}>
            {k}
          </button>
        ))}
        <button type="button" className="math-key" onClick={backspace} disabled={props.disabled} aria-label="Delete">
          ⌫
        </button>
      </div>
      <div className="math-tip">On a keyboard: type pi for π, sqrt for √, deg for °</div>
    </div>
  );
}
