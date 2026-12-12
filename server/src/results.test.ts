// Saved results: every attempt logged, the match saved under the class code's teacher, each student's private
// review link, teacher sign-in and class codes, each teacher seeing only their own classes, moving the earlier
// matches, deleting and the 30-day limit. Uses the in-memory store and test sign-ins (no Firebase needed).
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
/** `who` = a teacher's email (test sign-in); none = signed out */
const api = (path: string, who?: string, method = "GET", body?: unknown) =>
  fetch(URL + path, {
    method,
    headers: { ...(who ? { authorization: `Bearer test:${who}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
const DENG = "deng@school.org";
const OTHER = "other@school.org";

// A teacher signs in and makes two class codes
assert.equal((await api("/api/teacher/me")).status, 401, "signed out");
const meInfo: any = await (await api("/api/teacher/me", DENG)).json();
assert.equal(meInfo.email, DENG);
const p2: any = await (await api("/api/teacher/classes", DENG, "POST", { name: "Period 2" })).json();
const p5: any = await (await api("/api/teacher/classes", DENG, "POST", { name: "Period 5" })).json();
assert.match(p2.class.shown, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
assert.notEqual(p2.class.code, p5.class.code);
assert.equal((await api("/api/teacher/classes", DENG, "POST", { name: "  " })).status, 400, "a class needs a name");
const classes: any = await (await api("/api/teacher/classes", DENG)).json();
assert.deepEqual(classes.classes.map((c: any) => c.name), ["Period 2", "Period 5"]);
assert.deepEqual(((await (await api("/api/teacher/classes", OTHER)).json()) as any).classes, [], "another teacher sees none of them");
// Renaming: only your own
assert.equal((await api(`/api/teacher/classes/${p5.class.code}`, OTHER, "PATCH", { name: "Mine now" })).status, 404);
assert.equal((await api(`/api/teacher/classes/${p5.class.code}`, DENG, "PATCH", { name: "Period 5 (Trig)" })).status, 200);

// A room with a wrong class code can't be created; the message says why
await assert.rejects(new Client(URL).create("match", { name: "X", classCode: "ABCD-EFGH" }), /no class with the code ABCD-EFGH/);

const testSettings = {
  matchSeconds: 20, warningSeconds: 6, teleportSeconds: 9, checkpointSeconds: [], shelterCheckSeconds: 999,
  ceremonyGatherSeconds: 1, ceremonyRevealSeconds: 1,
};
// Typed in lower case with spaces: still the Period 2 code
const typed = ` ${p2.class.shown.toLowerCase().replace("-", " - ")} `;
const maya = await new Client(URL).create("match", { name: "Maya", classCode: typed, testSettings, testSpawn: near("loc-60") });
for (let i = 0; i < 20 && !(maya.state as any).className; i++) await sleep(50);
assert.equal((maya.state as any).className, "Period 2", "the lobby shows the class");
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

// Teacher: signed in, and only their own classes
assert.equal((await api("/api/teacher/matches")).status, 401);
assert.deepEqual(((await (await api("/api/teacher/matches", OTHER)).json()) as any).matches, []);
const list: any = await (await api("/api/teacher/matches", DENG)).json();
assert.equal(list.storage, "memory");
assert.equal(list.matches.length, 1);
const m = list.matches[0];
assert.deepEqual([m.classCode, m.className], [p2.class.code, "Period 2"]);
assert.equal((await api(`/api/teacher/matches/${m.id}`, OTHER)).status, 404, "another teacher can't open it");
assert.equal((await api(`/api/teacher/matches/${m.id}`, OTHER, "DELETE")).status, 404, "or delete it");
assert.equal(m.code, maya.state.code);
assert.deepEqual(m.top.map((t: any) => t.name), ["Maya", "Leo", "Kai"]);
const detail: any = await (await api(`/api/teacher/matches/${m.id}`, DENG)).json();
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
const list2: any = await (await api("/api/teacher/matches", DENG)).json();
assert.equal(list2.matches.length, 2);
assert.ok(list2.matches[0].endedAt >= list2.matches[1].endedAt, "newest first");
const leo2: any = await (await api(`/api/review/${tokens.get("Leo")}`)).json();
assert.deepEqual(leo2.player.attempts, [], "a new match starts a fresh log");
assert.equal(leo2.player.total, 10);

// Delete a match: its reviews go too
assert.equal((await api(`/api/teacher/matches/${m.id}`, DENG, "DELETE")).status, 200);
assert.equal((await api(`/api/review/${tokens.get("Leo")}`)).status, 200);
assert.equal((await api(`/api/teacher/matches/${m.id}`, DENG)).status, 404);
assert.equal((await api(`/api/review/${tokens.get("Maya")}`)).status, 200, "the other match is untouched");

// Older than 30 days: gone
assert.equal(await store.deleteExpired(Date.now() + KEEP_MS + 1000), 1);
assert.equal(((await (await api("/api/teacher/matches", DENG)).json()) as any).matches.length, 0);
assert.equal((await api(`/api/review/${tokens.get("Leo")}`)).status, 404);

// A room without a class code: saved (students get their links) but no teacher sees it
const solo = await new Client(URL).create("match", { name: "Solo", testSettings });
let soloToken = "";
solo.onMessage("review", (msg: { token: string }) => (soloToken = msg.token));
solo.send("start");
for (let i = 0; i < 200 && !soloToken; i++) await sleep(100);
assert.ok(soloToken, "the student still gets a review link");
assert.equal((await api(`/api/review/${soloToken}`)).status, 200);
assert.equal(((await (await api("/api/teacher/matches", DENG)).json()) as any).matches.length, 0);
void solo.leave();

// Matches saved before teacher accounts: moved once, with the earlier teacher password
const legacyEnd = Date.now();
await store.saveMatch(
  { id: "11111111-2222-4333-8444-555555555555", code: "OLDXX", themeId: "unit-circle", themeName: "Unit Circle World", startedAt: legacyEnd - 420000,
    endedAt: legacyEnd, expiresAt: legacyEnd + KEEP_MS, playerCount: 0, top: [] },
  [],
);
assert.equal(((await (await api("/api/teacher/me", DENG)).json()) as any).unownedMatches, 1);
assert.equal((await api("/api/teacher/claim", DENG, "POST", { password: "nope" })).status, 401);
const moved: any = await (await api("/api/teacher/claim", DENG, "POST", { password: "class-secret" })).json();
assert.equal(moved.moved, 1);
assert.deepEqual(((await (await api("/api/teacher/matches", DENG)).json()) as any).matches.map((x: any) => x.code), ["OLDXX"]);
assert.equal(((await (await api("/api/teacher/me", OTHER)).json()) as any).unownedMatches, 0, "nothing left to move");

// Deleting a class code: rooms can't use it any more
assert.equal((await api(`/api/teacher/classes/${p2.class.code}`, OTHER, "DELETE")).status, 404);
assert.equal((await api(`/api/teacher/classes/${p2.class.code}`, DENG, "DELETE")).status, 200);
await assert.rejects(new Client(URL).create("match", { name: "Y", classCode: p2.class.shown }), /no class with the code/);

// Too many wrong passwords: a pause
for (let i = 0; i < 10; i++) await api("/api/teacher/claim", OTHER, "POST", { password: "wrong" });
assert.equal((await api("/api/teacher/claim", OTHER, "POST", { password: "class-secret" })).status, 429);

console.log("results tests passed");
for (const r of [maya, leo, kai]) void r.leave();
await sleep(200);
process.exit(0);
