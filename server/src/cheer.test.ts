// The words under each player's own result. Run from server/: npx tsx src/cheer.test.ts
import assert from "node:assert/strict";
import { cheerFor, factFor, joinNames, type ResultRow } from "../../client/src/game/cheer.js";

let n = 0;
const row = (total: number, step: number, extra: Partial<ResultRow> = {}): ResultRow => ({
  id: `p${n++}`, name: `P${n}`, living: total, treasure: 0, total, rank: 0, step, correct: 3, hardCorrect: 0, hungry: 0, ...extra,
});
const W = "Unit Circle World";

{
  const all = [row(45, 1), row(38, 2), row(31, 3), row(31, 3), row(27, 0), row(20, 0), row(15, 0), row(12, 0), row(10, 0), row(9, 0), row(5, 0, { living: 0 })];
  assert.equal(cheerFor(all[0], all, W), "Champion of Unit Circle World! 🏆 Amazing work.");
  assert.match(cheerFor(all[1], all, W), /podium\. Just 7 points behind/);
  assert.equal(cheerFor(all[4], all, W), "Only 4 points from the podium! One medium question would have done it. 💪");
  assert.equal(cheerFor(all[5], all, W), "Great effort! You beat 5 classmates. Aim for the podium next round!");
  assert.equal(cheerFor(all[8], all, W), "Every question you try makes you stronger. Next round is yours!");
  assert.match(cheerFor(all[10], all, W), /^Tough round/);
}
{
  const all = [row(20, 1), row(20, 1), row(10, 2), row(8, 3), row(1, 0)];
  assert.equal(cheerFor(all[0], all, W), "You share the win! 🏆 Amazing work.");
  assert.equal(cheerFor(all[4], all, W), "Only 7 points from the podium! You're so close. 💪");
}
{
  const all = [row(20, 1), row(10, 2), row(8, 3), row(7, 0)];
  assert.equal(cheerFor(all[3], all, W), "Only 1 point from the podium! One medium question would have done it. 💪");
}
assert.equal(factFor(row(1, 0, { correct: 7 })), "You answered 7 questions correctly and never went hungry.");
assert.equal(factFor(row(1, 0, { correct: 10, hardCorrect: 3 })), "You answered 10 questions correctly, including 3 hard ones, and never went hungry.");
assert.equal(factFor(row(1, 0, { correct: 1, hardCorrect: 1, hungry: 2 })), "You answered 1 question correctly, including 1 hard one.");
assert.equal(factFor(row(1, 0, { correct: 2, hungry: 1 })), "You answered 2 questions correctly.");
assert.match(factFor(row(1, 0, { correct: 0 })), /fundamental/);
assert.equal(joinNames(["Ava", "Sam", "Kai"]), "Ava, Sam & Kai");
console.log("cheer tests passed");
