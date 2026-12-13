// The built-in world "Oops! Infinite Loops!": its map is playable and its 54 questions fit the game.
// (Every Java snippet is run in real Java by tools/questions/check_loops.py.) Run from server/: npx tsx src/loops.test.ts
import assert from "node:assert/strict";
import { loadTheme, LEVELS } from "./content.js";
import { BUILT_IN_WORLDS, getTheme, mapProblems } from "./worlds.js";
import { checkQuestions } from "./teacherContent.js";
import { isBlocked, INTERACT_RADIUS } from "../../shared/movement.js";
import { ICON_KEYS, typeIcon, typeName } from "../../shared/mapTypes.js";
import { normalizeText } from "./answers.js";

assert.ok(BUILT_IN_WORLDS.includes("oops-loops"), "listed as a built-in world");
const theme = loadTheme("oops-loops");
const { map, questions } = theme;
assert.equal(map.name, "Oops! Infinite Loops!");
assert.deepEqual(mapProblems(map), [], "the map passes the same checks as a teacher's world");
assert.equal((await getTheme("oops-loops", async () => null)).theme, theme);

// Names and icons
assert.equal(typeName(map, "food"), "Bytes");
assert.equal(typeName(map, "water"), "Java");
assert.equal(typeName(map, "shelter"), "Server Room");
assert.equal(typeName(map, "treasure"), "Storage");
assert.deepEqual(["food", "water", "shelter", "treasure"].map((t) => typeIcon(map, t as any)), ["food", "soup", "server", "keyboard"]);
assert.ok(ICON_KEYS.includes("soup") && ICON_KEYS.includes("keyboard"));

// Locations in driving order: i = 0 … i = 11, type follows i % 4
map.locations.forEach((l, i) => {
  assert.equal(l.label, `i = ${i}`);
  assert.equal(l.type, ["food", "water", "shelter", "treasure"][i % 4]);
});

// Every location can be reached on foot from the gathering place (flood fill on a 20 px grid)
const STEP = 20;
const cols = Math.ceil(map.width / STEP), rows = Math.ceil(map.height / STEP);
const seen = new Uint8Array(cols * rows);
const g = map.playground;
const queue = [[Math.round(g.x / STEP), Math.round(g.y / STEP)]];
seen[queue[0][1] * cols + queue[0][0]] = 1;
while (queue.length) {
  const [cx, cy] = queue.pop()!;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[ny * cols + nx]) continue;
    if (isBlocked({ x: nx * STEP, y: ny * STEP }, map)) continue;
    seen[ny * cols + nx] = 1;
    queue.push([nx, ny]);
  }
}
for (const l of map.locations) {
  let ok = false;
  for (let y = 0; y < rows && !ok; y++) for (let x = 0; x < cols && !ok; x++) {
    if (seen[y * cols + x] && Math.hypot(x * STEP - l.x, y * STEP - l.y) < INTERACT_RADIUS - 10) ok = true;
  }
  assert.ok(ok, `${l.label} can be reached`);
}

// Questions: one per location and level, 3 backups per level in each pool, all valid for the teacher editor too
assert.equal(questions.length, 54);
for (const l of map.locations) for (const lv of LEVELS) {
  assert.equal(questions.filter((q) => q.slot === l.id && q.level === lv).length, 1, `${l.label} ${lv}`);
}
for (const pool of ["backup-living", "backup-treasure"]) for (const lv of LEVELS) {
  assert.equal(questions.filter((q) => q.slot === pool && q.level === lv).length, 3, `${pool} ${lv}`);
}
for (const q of questions) {
  assert.ok(q.kind === "text" || q.kind === "choice", q.id);
  if (q.kind === "choice") {
    assert.equal(q.choices!.length, 4, q.id);
    assert.equal(q.choices![0], q.answer, q.id);
  } else assert.ok(normalizeText(q.answer).length > 0, q.id);
  assert.ok(!/\bdo\s*\{|\bbreak;|\bcontinue;/.test(`${q.code ?? ""} ${(q.choices ?? []).join(" ")}`), `${q.id}: the class uses only for, while and if/else`);
}
const checked = checkQuestions(questions, theme);
assert.deepEqual(checked.setErrors, []);
assert.deepEqual(checked.checks.filter((c) => c.errors.length || c.warnings.length), [], "no errors or warnings in the teacher editor's checks");
console.log("Oops! Infinite Loops! world: all checks passed");
