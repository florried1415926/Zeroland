// Run: npx tsx server/src/answers.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkMathAnswer } from "./answers.js";

const yes = (input: string, correct: string) => assert.deepEqual(checkMathAnswer(input, correct), { ok: true, correct: true }, `${input} should equal ${correct}`);
const no = (input: string, correct: string) => assert.deepEqual(checkMathAnswer(input, correct), { ok: true, correct: false }, `${input} should not equal ${correct}`);
const unreadable = (input: string, correct: string) => assert.equal(checkMathAnswer(input, correct).ok, false, `${input} should be refused`);

// Same value, different spellings
yes("√3/2", "√3/2");
yes("sqrt(3)/2", "√3/2");
yes("sqrt3/2", "√3/2");
yes("(1/2)√3", "√3/2");
yes("1/2 √3", "√3/2");
yes("-2√3/3", "−2√3/3");
yes("−2/√3", "−2√3/3");
yes("-2/sqrt(3)", "−2√3/3");
yes("-1/√3", "−√3/3");
yes("2pi/3", "2π/3");
yes("2π/3", "2π/3");
yes("3π/2", "3π/2");
yes("3pi/2", "3π/2");
yes("(3/2)π", "3π/2");
yes("1/2", "1/2");
yes("2/4", "1/2");
yes("-1", "−1");
yes("2", "2");
yes("√2", "√2");
yes("-sqrt(2)", "−√2");

// Degrees: ° optional when the answer is in degrees
yes("270", "270°");
yes("270°", "270°");
yes("270 deg", "270°");
yes("270degrees", "270°");
no("3π/2", "270°");
no("270°", "3π/2");

// Wrong values
no("√3/2", "1/2");
no("-√2/2", "√2/2");
no("π/3", "2π/3");
no("1", "−1");

// Not exact or not readable: the student is told, nothing counts
unreadable("0.866", "√3/2");
unreadable("1.5π", "3π/2");
unreadable("sin(π/3)", "√3/2");
unreadable("", "1/2");
unreadable("√3/", "√3/2");
unreadable("(1/2", "1/2");
unreadable("1/0", "1/2");

// Every typed answer in the question file can be read and matches itself
const bank = JSON.parse(readFileSync(new URL("../../shared/questions/unit-circle.json", import.meta.url), "utf8"));
for (const q of bank.questions) if (q.kind === "math") yes(q.answer, q.answer);

console.log("answer checker tests passed");
