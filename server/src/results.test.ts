// Saved results: every attempt logged, the match saved, each student's private review link, the teacher API,
// deleting and the 30-day limit. Uses the in-memory store (no Firebase needed).
// Run from server/: npx tsx src/results.test.ts
process.env.ZEROLAND_TEST = "1";
process.env.TEACHER_PASSWORD = "class-secret";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme } from "./content.js";
import { registerApi } from "./api.js";
import { KEEP_MS, useMemoryStoreForTests } from "./results.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2591;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");
const { playground } = theme.map;
const near = (id: string) => {
  const l = theme.map.locations.find((x) => x.id === id)!;
  const d = Math.hypot(l.x - playground.x, l.y - playground.y);
  return { x: l.x - ((l.x - playground.x) / d) * 50, y: l.y - ((l.y - playground.y) / d) * 50 };
};
const store = useMemoryStoreForTests();
const server = defineServer({
  rooms: { match: defineRoom(MatchRoom) },
  express: (app: any) => registerApi(app),
  greet: false,
  logger: { info() {}, warn() {}, error() {}, debug() {} },
} as any);
await server.listen(PORT);

function next<T>(room: Room, type: string, ms = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}
const bank = (q: QuestionMsg) => theme.questions.find((x) => x.text === q.text)!;
async function answer(room: Room, locationId: string, right: boolean) {
  room.send("open", { locationId });
  const q = await next<QuestionMsg>(room, "question");
  const b = bank(q);
  const wrongChoice = q.choices?.find((c) => c !== b.choices![0]);
  room.send("answer", q.kind === "choice" ? { choice: q.choices!.indexOf(right ? b.choices![0] : wrongChoice!) } : { text: right ? b.answer : "7" });
  return next<ResultMsg>(room, "result");
}
const api = (path: string, password?: string, method = "GET") =>
  fetch(URL + path, { method, headers: password === undefined ? {} : { "x-teacher-password": password } });

const testSettings = {
  matchSeconds: 20, warningSeconds: 6, teleportSeconds: 9, checkpointSeconds: [], shelterCheckSeconds: 999,
  ceremonyGatherSeconds: 1, ceremonyRevealSeconds: 1,
};
const maya = await new Client(URL).create("match", { name: "Maya", testSettings, testSpawn: near("loc-60") });
const leo = await new Client(URL).joinById(maya.roomId, { name: "Leo", testSpawn: near("loc-30") });
const kai = await new Client(URL).joinById(maya.roomId, { name: "Kai", testSpawn: near("loc-120") });
const tokens = new Map<string, string>();
for (const [r, n] of [[maya, "Maya"], [leo, "Leo"], [kai, "Kai"]] as const) r.onMessage("review", (m: { token: string }) => tokens.set(n, m.token));
maya.send("start");
await sleep(400);

// Maya: treasure fundamental right, medium wrong, medium (backup) right. Leo: one food question right.
// Kai: opens a question and is still on it at the teleport.
assert.equal((await answer(maya, "loc-60", true)).correct, true);
assert.equal((await answer(maya, "loc-60", false)).correct, false);
assert.equal((await answer(maya, "loc-60", true)).correct, true);
assert.equal((await answer(leo, "loc-30", true)).correct, true);
kai.send("open", { locationId: "loc-120" });
const kaiQ = await next<QuestionMsg>(kai, "question");

// The match ends (teleport at 9 s) and is saved; each player gets their own private link.
await next(kai, "cancelled");
for (let i = 0; i < 60 && tokens.size < 3; i++) await sleep(100);
assert.equal(tokens.size, 3, "every player gets a review link");
assert.equal(new Set(tokens.values()).size, 3, "links are all different");

// A student's review: only their own questions, with answers and explanations.
const mayaReview: any = await (await api(`/api/review/${tokens.get("Maya")}`)).json();
assert.equal(mayaReview.player.name, "Maya");
assert.equal(mayaReview.match.playerCount, 3);
assert.equal(mayaReview.match.themeName, "Unit Circle World");
assert.equal(mayaReview.player.attempts.length, 3);
const [a1, a2, a3] = mayaReview.player.attempts;
assert.deepEqual([a1.level, a1.correct, a2.level, a2.correct, a3.level, a3.correct], ["fundamental", true, "medium", false, "medium", true]);
assert.ok(a1.reward.includes("treasure"), a1.reward);
assert.equal(a2.reward, "");
assert.ok(a2.given && a2.given !== a2.correctAnswer, "the wrong answer is recorded as given");
assert.ok(a2.explanation && a2.correctAnswer);
assert.notEqual(a2.questionId, a3.questionId, "the retry is a backup question");
assert.deepEqual(mayaReview.player.levels, { fundamental: { attempted: 1, correct: 1 }, medium: { attempted: 2, correct: 1 }, hard: { attempted: 0, correct: 0 } });
assert.equal(JSON.stringify(mayaReview).includes("Leo"), false, "no other student's data in a review");

const kaiReview: any = await (await api(`/api/review/${tokens.get("Kai")}`)).json();
assert.equal(kaiReview.player.attempts.length, 1);
const open = kaiReview.player.attempts[0];
assert.deepEqual([open.correct, open.text, open.given, open.correctAnswer, open.explanation], [null, kaiQ.text, undefined, undefined, undefined]);
assert.deepEqual(kaiReview.player.levels.fundamental, { attempted: 0, correct: 0 }, "not finished isn't counted as attempted");

assert.equal((await api("/api/review/not-a-real-link-0123456789")).status, 404);

// Teacher: password needed
assert.equal((await api("/api/teacher/matches")).status, 401);
assert.equal((await api("/api/teacher/matches", "nope")).status, 401);
const list: any = await (await api("/api/teacher/matches", "class-secret")).json();
assert.equal(list.storage, "memory");
assert.equal(list.matches.length, 1);
const m = list.matches[0];
assert.equal(m.code, maya.state.code);
assert.deepEqual(m.top.map((t: any) => t.name), ["Maya", "Leo", "Kai"]);
const detail: any = await (await api(`/api/teacher/matches/${m.id}`, "class-secret")).json();
assert.deepEqual(detail.players.map((p: any) => [p.name, p.rank, p.total]), [["Maya", 1, 19], ["Kai", 2, 10], ["Leo", 2, 10]]);
assert.equal(detail.players[0].attempts.length, 3);

// A second match in the same room is saved separately
for (let i = 0; i < 100 && (maya.state as any).ceremonyStage !== "results"; i++) await sleep(100);
for (const r of [maya, leo, kai]) r.send("again");
await sleep(200);
tokens.clear();
maya.send("start");
await sleep(400);
for (let i = 0; i < 150 && tokens.size < 3; i++) await sleep(100);
const list2: any = await (await api("/api/teacher/matches", "class-secret")).json();
assert.equal(list2.matches.length, 2);
assert.ok(list2.matches[0].endedAt >= list2.matches[1].endedAt, "newest first");
const leo2: any = await (await api(`/api/review/${tokens.get("Leo")}`)).json();
assert.deepEqual(leo2.player.attempts, [], "a new match starts a fresh log");
assert.equal(leo2.player.total, 10);

// Delete a match: its reviews go too
assert.equal((await api(`/api/teacher/matches/${m.id}`, "class-secret", "DELETE")).status, 200);
assert.equal((await api(`/api/review/${tokens.get("Leo")}`)).status, 200);
assert.equal((await api(`/api/teacher/matches/${m.id}`, "class-secret")).status, 404);
assert.equal((await api(`/api/review/${tokens.get("Maya")}`)).status, 200, "the other match is untouched");

// Older than 30 days: gone
assert.equal(await store.deleteExpired(Date.now() + KEEP_MS + 1000), 1);
assert.equal(((await (await api("/api/teacher/matches", "class-secret")).json()) as any).matches.length, 0);
assert.equal((await api(`/api/review/${tokens.get("Leo")}`)).status, 404);

// Too many wrong passwords: a pause
for (let i = 0; i < 10; i++) await api("/api/teacher/matches", "wrong");
assert.equal((await api("/api/teacher/matches", "class-secret")).status, 429);

console.log("results tests passed");
for (const r of [maya, leo, kai]) void r.leave();
await sleep(200);
process.exit(0);
