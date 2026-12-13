// The words under a player's own result: an encouraging sentence and one true fact about their game.

export interface ResultRow {
  id: string;
  name: string;
  living: number;
  treasure: number;
  total: number;
  rank: number;
  step: number;
  correct: number;
  hardCorrect: number;
  hungry: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Medium questions give at least 4 points, so a gap this small was one medium question away. */
const ONE_MEDIUM = 4;
/** "Just missed the podium" covers gaps up to this many points. */
const NEAR_PODIUM = 9;

export function cheerFor(me: ResultRow, all: ResultRow[], worldName: string, supplyWords = "food and water"): string {
  const winners = all.filter((r) => r.step === 1);
  if (me.step === 1) {
    return winners.length > 1 ? "You share the win! 🏆 Amazing work." : `Champion of ${worldName}! 🏆 Amazing work.`;
  }
  if (me.step === 2 || me.step === 3) {
    const gap = (winners[0]?.total ?? me.total) - me.total;
    return `Brilliant! You made the podium. Just ${plural(gap, "point")} behind the winner. 🎉`;
  }
  if (me.living === 0) return `Tough round, but you kept going. Grab ${supplyWords} early next time!`;
  const third = all.find((r) => r.step === 3);
  const gap = third ? third.total - me.total : Infinity;
  if (gap <= ONE_MEDIUM) return `Only ${plural(gap, "point")} from the podium! One medium question would have done it. 💪`;
  if (gap <= NEAR_PODIUM) return `Only ${plural(gap, "point")} from the podium! You're so close. 💪`;
  const beaten = all.filter((r) => r.total < me.total).length;
  if (beaten >= 3) return `Great effort! You beat ${beaten} classmates. Aim for the podium next round!`;
  return "Every question you try makes you stronger. Next round is yours!";
}

export function factFor(me: ResultRow): string {
  if (me.correct === 0) return "Next round, start with the fundamental questions to collect supplies early.";
  const parts = [`You answered ${plural(me.correct, "question")} correctly`];
  if (me.hardCorrect > 0) parts.push(`including ${plural(me.hardCorrect, "hard one")}`);
  let text = parts.join(", ");
  if (me.hungry === 0) text += parts.length > 1 ? ", and never went hungry" : " and never went hungry";
  return `${text}.`;
}

/** "Ava", "Ava & Sam", "Ava, Sam & Kai" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}
