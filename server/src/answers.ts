// Checks typed "exact math" answers such as √3/2, -2√3/3, 5π/3 or 270°.
//
// Students may type π as "pi", √ as "sqrt" and ° as "deg". Only exact forms are allowed:
// numbers without decimals, π, √, + - × / and brackets. The value of the student's answer
// is compared with the value of the correct answer, so √3/2, sqrt(3)/2 and (1/2)√3 all count.

export type CheckResult =
  | { ok: true; correct: boolean }
  | { ok: false; message: string }; // the input can't be read: tell the student, don't count it as wrong

const EPS = 1e-9;

/**
 * Typed short answers (e.g. a loop's output "0 1 2", or "12"): compared ignoring extra spaces and capitals,
 * and treating curly quotes and dashes as plain ones.
 */
export function normalizeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[−–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Turns the different ways of typing into one spelling. */
export function normalizeAnswer(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/[×·*]/g, "*")
    .replace(/÷/g, "/")
    .replace(/pi/g, "π")
    .replace(/sqrt/g, "√")
    .replace(/deg(rees?)?/g, "°")
    .replace(/\s+/g, "");
}

type Tok = { t: "num"; v: number } | { t: "pi" } | { t: "sqrt" } | { t: "op"; v: "+" | "-" | "*" | "/" } | { t: "(" } | { t: ")" };

function tokenize(s: string): Tok[] | string {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c >= "0" && c <= "9") {
      let j = i;
      while (j < s.length && s[j] >= "0" && s[j] <= "9") j++;
      out.push({ t: "num", v: Number(s.slice(i, j)) });
      i = j;
    } else if (c === "π") { out.push({ t: "pi" }); i++; }
    else if (c === "√") { out.push({ t: "sqrt" }); i++; }
    else if (c === "+" || c === "-" || c === "*" || c === "/") { out.push({ t: "op", v: c }); i++; }
    else if (c === "(") { out.push({ t: "(" }); i++; }
    else if (c === ")") { out.push({ t: ")" }); i++; }
    else if (c === "." || c === ",") return "Use an exact answer: no decimals. For example √2/2, not 0.707.";
    else return `The answer can't contain "${c}". Use numbers, π, √, fractions and brackets.`;
  }
  return out;
}

/** Evaluates an exact expression. Implicit multiplication is allowed: 2π, 2√3, (1/2)√3, π/3. */
export function evaluateExact(input: string): number | string {
  const tokenized = tokenize(input);
  if (typeof tokenized === "string") return tokenized;
  const toks: Tok[] = tokenized;
  if (toks.length === 0) return "Type an answer first.";
  let p = 0;
  const peek = () => toks[p];
  const fail = "That answer isn't complete. Check the brackets and operators.";

  const startsAtom = (k?: Tok) => !!k && (k.t === "num" || k.t === "pi" || k.t === "sqrt" || k.t === "(");

  function expr(): number {
    let v = term();
    while (peek()?.t === "op" && ((peek() as any).v === "+" || (peek() as any).v === "-")) {
      const op = (toks[p++] as any).v;
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  function term(): number {
    let v = unary();
    for (;;) {
      const k = peek();
      if (k?.t === "op" && (k.v === "*" || k.v === "/")) {
        p++;
        const r = unary();
        v = k.v === "*" ? v * r : v / r;
      } else if (startsAtom(k)) {
        v = v * atom(); // implicit multiplication
      } else return v;
    }
  }
  function unary(): number {
    const k = peek();
    if (k?.t === "op" && (k.v === "-" || k.v === "+")) {
      p++;
      const v = unary();
      return k.v === "-" ? -v : v;
    }
    return atom();
  }
  function atom(): number {
    const k = toks[p++];
    if (!k) throw new Error(fail);
    if (k.t === "num") return k.v;
    if (k.t === "pi") return Math.PI;
    if (k.t === "sqrt") {
      const v = atom();
      if (v < 0) throw new Error("A square root needs a number that isn't negative.");
      return Math.sqrt(v);
    }
    if (k.t === "(") {
      const v = expr();
      if (toks[p++]?.t !== ")") throw new Error(fail);
      return v;
    }
    throw new Error(fail);
  }

  try {
    const v = expr();
    if (p !== toks.length) return fail;
    if (!Number.isFinite(v)) return "That answer divides by zero.";
    return v;
  } catch (e) {
    return (e as Error).message;
  }
}

function close(a: number, b: number) {
  return Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Checks a typed answer against the correct one (written as in the question file).
 * If the correct answer is in degrees (ends in °), the student's ° is optional and the
 * numbers are compared in degrees. Otherwise a ° in the student's answer is marked wrong.
 */
export function checkMathAnswer(input: string, correct: string): CheckResult {
  const s = normalizeAnswer(input);
  if (!s) return { ok: false, message: "Type an answer first." };
  const want = normalizeAnswer(correct);
  const wantDeg = want.endsWith("°");
  const gotDeg = s.endsWith("°");
  if (s.slice(0, -1).includes("°")) return { ok: false, message: "Put ° only at the end of the answer." };
  const a = evaluateExact(gotDeg ? s.slice(0, -1) : s);
  if (typeof a === "string") return { ok: false, message: a };
  const b = evaluateExact(wantDeg ? want.slice(0, -1) : want);
  if (typeof b === "string") throw new Error(`Question answer "${correct}" can't be read: ${b}`);
  if (gotDeg && !wantDeg) return { ok: true, correct: false };
  return { ok: true, correct: close(a, b) };
}
