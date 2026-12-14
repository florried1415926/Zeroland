// The built-in world "Right on the Angle! - SOHCAHTOA Showdown": its map is playable, every typed answer equals its true
// value (checked with the game's own answer checker), and the drawings follow the teacher's rules.
// Run from server/: npx tsx src/rightangle.test.ts
import assert from "node:assert/strict";
import { figureFor, loadTheme, LEVELS, withFigures } from "./content.js";
import { BUILT_IN_WORLDS, mapProblems } from "./worlds.js";
import { checkQuestions, effectiveQuestions } from "./teacherContent.js";
import { checkMathAnswer } from "./answers.js";
import { isBlocked, INTERACT_RADIUS } from "../../shared/movement.js";
import { ICON_KEYS, typeIcon, typeName } from "../../shared/mapTypes.js";

assert.ok(BUILT_IN_WORLDS.includes("right-angle"));
const theme = loadTheme("right-angle");
const { map, questions } = theme;
assert.equal(map.name, "Right on the Angle! - SOHCAHTOA Showdown");
assert.equal(map.playground.name, "Pythagoras Plaza");
// The only map "problem" allowed is spacing: C and F sit 265 px apart (fine on foot, closer than teachers' worlds may be).
assert.deepEqual(mapProblems(map).filter((p) => !/too close together/.test(p)), []);

assert.deepEqual(["food", "water", "shelter", "treasure"].map((t) => typeName(map, t as any)), ["Strawberry Donut", "Pink Drink", "Castle Tower", "Triangle Gem"]);
assert.deepEqual(["food", "water", "shelter", "treasure"].map((t) => typeIcon(map, t as any)), ["donut", "pinkdrink", "castle", "trigem"]);
for (const k of ["donut", "pinkdrink", "castle", "trigem"]) assert.ok(ICON_KEYS.includes(k), k);

// Locations: A, AB, B, BC, C, CA, D, DE, E, EF, F, FD; types take turns; every label has its own direction
const labels = ["A", "AB", "B", "BC", "C", "CA", "D", "DE", "E", "EF", "F", "FD"];
map.locations.forEach((l, i) => {
  assert.equal(l.label, labels[i]);
  assert.equal(l.type, ["food", "water", "shelter", "treasure"][i % 4]);
  assert.equal(typeof l.labelAngle, "number", `${l.label} has a label direction`);
});
// Every label sits outside its triangle: test the label's position against the triangle's corners
const corner = (n: string) => map.locations.find((l) => l.label === n)!;
const inside = (p: { x: number; y: number }, [a, b, c]: { x: number; y: number }[]) => {
  const s = (p1: any, p2: any, p3: any) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
for (const l of map.locations) {
  const t = (l.labelAngle! * Math.PI) / 180;
  const at = { x: l.x + Math.cos(t) * 100, y: l.y + Math.sin(t) * 100 };
  for (const tri of [["A", "B", "C"], ["D", "E", "F"]]) assert.ok(!inside(at, tri.map(corner)), `${l.label}'s label is outside triangle ${tri.join("")}`);
}

// Every location can be reached on foot from Pythagoras Plaza
const STEP = 20, cols = Math.ceil(map.width / STEP), rows = Math.ceil(map.height / STEP);
const seen = new Uint8Array(cols * rows);
const start = [Math.round(map.playground.x / STEP), Math.round(map.playground.y / STEP)];
const queue = [start];
seen[start[1] * cols + start[0]] = 1;
while (queue.length) {
  const [cx, cy] = queue.pop()!;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[ny * cols + nx] || isBlocked({ x: nx * STEP, y: ny * STEP }, map)) continue;
    seen[ny * cols + nx] = 1;
    queue.push([nx, ny]);
  }
}
for (const l of map.locations) {
  let ok = false;
  for (let i = 0; i < seen.length && !ok; i++) if (seen[i] && Math.hypot((i % cols) * STEP - l.x, Math.floor(i / cols) * STEP - l.y) < INTERACT_RADIUS - 10) ok = true;
  assert.ok(ok, `${l.label} can be reached`);
}

// Questions: 3 per location, 3 backups per level in each pool, valid for the teacher's editor too
assert.equal(questions.length, 54);
for (const l of map.locations) for (const lv of LEVELS) assert.equal(questions.filter((q) => q.slot === l.id && q.level === lv).length, 1, `${l.label} ${lv}`);
for (const pool of ["backup-living", "backup-treasure"]) for (const lv of LEVELS) assert.equal(questions.filter((q) => q.slot === pool && q.level === lv).length, 3);
const checked = checkQuestions(questions, theme);
assert.deepEqual(checked.setErrors, []);
assert.deepEqual(checked.checks.filter((c) => c.errors.length), [], "no errors in the teacher editor's checks");

// Every typed answer is right: the game's checker accepts the answer itself and its true value's other forms
for (const q of questions as any[]) {
  if (q.kind === "choice") {
    assert.equal(q.choices[0], q.answer, q.id);
    continue;
  }
  assert.equal(q.kind, "math", q.id);
  const r = checkMathAnswer(q.answer, q.answer);
  assert.ok(r.ok && r.correct, `${q.id}: ${q.answer}`);
  assert.ok(Math.abs(evalExact(q.answer) - q.value) < 1e-9, `${q.id}: ${q.answer} is ${q.value}`);
}
for (const [id, other] of [["T-12", "1/√3"], ["T-16", "2/√3"], ["T-04", "1/√2"], ["T-11", "10/6"], ["T-B16", "√12"], ["T-25", "12/√3"]]) {
  const q = questions.find((x) => x.id === id)!;
  const r = checkMathAnswer(other, q.answer);
  assert.ok(r.ok && r.correct, `${id}: ${other} counts as ${q.answer}`);
}
function evalExact(s: string) {
  return Function(`return (${s.replace(/(\d)√(\d+)/g, "$1*Math.sqrt($2)").replace(/√(\d+)/g, "Math.sqrt($1)")})`)();
}

// Drawings: only on fundamental and medium questions, never on the special triangles (30°, 45°, 60°)
const withFig = questions.filter((q) => q.figure);
assert.equal(withFig.length, 15);
for (const q of withFig) {
  assert.notEqual(q.level, "hard", `${q.id}: no drawings on hard questions`);
  assert.ok(!/30°|45°|60°|30-60-90|45-45-90/.test(q.text + q.explanation), `${q.id}: no drawings for the special triangles`);
  assert.match(q.figure!, /^<svg [^>]*viewBox="0 0 360 230"/);
  assert.ok(!/<script|on\w+=|href/i.test(q.figure!), `${q.id}: the drawing is only shapes and text`);
  assert.ok(q.figure!.length < 2000, `${q.id}: small (${q.figure!.length} bytes)`);
}
// The drawings come back with saved results (they are not stored with every answer)
assert.equal(figureFor("right-angle", "T-07"), questions.find((q) => q.id === "T-07")!.figure);
assert.equal(figureFor("right-angle", "T-01"), undefined);
assert.equal(figureFor("w-abcdefghij", "T-07"), undefined, "teachers' worlds have no drawings");
const back = withFigures("right-angle", { attempts: [{ questionId: "T-07" }, { questionId: "T-01" }] });
assert.ok((back.attempts[0] as any).figure && !(back.attempts[1] as any).figure);
// A teacher who rewords a question with a drawing keeps the drawing
const t07 = questions.find((q) => q.id === "T-07")!;
const mine = effectiveQuestions(questions, { settings: null, questionOverrides: [{ ...t07, text: "What is sin θ?", figure: undefined }], removedIds: [] } as any)!;
assert.equal(mine.find((q) => q.id === "T-07")!.figure, t07.figure);
assert.equal(mine.find((q) => q.id === "T-07")!.text, "What is sin θ?");
console.log("Right on the Angle! world: all checks passed");
