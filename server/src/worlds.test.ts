// Teachers' worlds: building one, what keeps it from being ready, its picture, private and public use,
// typed short answers with code, and other teachers' copies following the creator's fixes.
// Run from server/: npx tsx src/worlds.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { registerApi } from "./api.js";
import { useMemoryStoreForTests } from "./results.js";
import { effectiveQuestions } from "./teacherContent.js";
import type { Question } from "./content.js";
import type { MapData } from "../../shared/mapTypes.js";
import type { QuestionMsg, ResultMsg } from "../../shared/protocol.js";

const PORT = 2595;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
useMemoryStoreForTests();
const server = defineServer({
  rooms: { match: defineRoom(MatchRoom) },
  express: (app: any) => registerApi(app),
  greet: false,
  logger: { info() {}, warn() {}, error() {}, debug() {} },
} as any);
await server.listen(PORT);

const api = async (path: string, who?: string, method = "GET", body?: unknown): Promise<any> => {
  const res = await fetch(URL + path, {
    method,
    headers: { ...(who ? { authorization: `Bearer test:${who}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, ...(type.includes("json") ? ((await res.json()) as object) : { bytes: Buffer.from(await res.arrayBuffer()), type }) };
};
function next<T>(room: Room, type: string, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}
const A = "creator@school.org";
const B = "other@school.org";
const codeA = (await api("/api/teacher/classes", A, "POST", { name: "CS Period 3" })).class.shown;
const codeB = (await api("/api/teacher/classes", B, "POST", { name: "CS Period 6" })).class.shown;

// ---------- A new world: the map starts complete, the questions don't ----------
const created = await api("/api/teacher/worlds", A, "POST", { name: "Loop Park" });
const id: string = created.world.id;
assert.match(id, /^w-[a-z0-9]{10}$/);
assert.equal(created.world.ready, false);
assert.ok(created.world.problems.every((p: string) => /question/.test(p)), created.world.problems.join(" | "));
assert.equal((await api(`/api/teacher/worlds/${id}`, B)).status, 404, "only the creator opens it");

// Renaming and moving things; problems are explained
const map: MapData = structuredClone(created.world.map);
map.names = { treasure: "Gold", shelter: "Server room", food: "Snacks", water: "Energy drinks" };
map.icons = { treasure: "gold", shelter: "server", food: "pizza", water: "battery" };
map.playground.name = "Public Park";
map.locations[1].x = map.locations[0].x + 50;
map.locations[1].y = map.locations[0].y;
map.obstacles = [{ x: map.locations[2].x, y: map.locations[2].y, w: 200, h: 120 }, { x: 300, y: 300, r: 80 }];
map.locations[3].label = map.locations[4].label;
let saved = await api(`/api/teacher/worlds/${id}`, A, "PUT", { map });
const problems = saved.world.problems.join(" | ");
assert.match(problems, /Spot 1 and Spot 2 are too close together/);
assert.match(problems, /Spot 3 is inside or touching a blocked area/);
assert.match(problems, /Two locations share the label "spot 5"/);
assert.equal(saved.world.map.podium.first.y, saved.world.map.playground.y - 64, "the podium follows the gathering place");
// Fix them
map.locations[1] = { ...created.world.map.locations[1] };
map.obstacles = [{ x: 300, y: 300, r: 80 }, { x: 2100, y: 1600, w: 300, h: 120 }];
map.locations.forEach((l, i) => (l.label = ["for (i = 0; i < 3; i++)", "while (x > 0)", "i++", "do { } while", "break", "continue", "i += 2", "x--", "for each", "nested loop", "off by one", "infinite?"][i]));
map.description = "  A park   where every path is a loop.  " + "x".repeat(200);
saved = await api(`/api/teacher/worlds/${id}`, A, "PUT", { map, visibility: "private" });
assert.equal(saved.world.map.description.length, 120, "the short description is trimmed to 120 characters");
assert.ok(saved.world.map.description.startsWith("A park where every path is a loop."), "extra spaces are tidied");
map.description = "A park where every path is a loop.";
saved = await api(`/api/teacher/worlds/${id}`, A, "PUT", { map, visibility: "private" });
assert.ok(saved.world.problems.every((p: string) => /question/.test(p)), saved.world.problems.join(" | "));
assert.equal(saved.world.map.names.treasure, "Gold");

// The picture: stored and served
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const up = await api(`/api/teacher/worlds/${id}/background`, A, "PUT", { type: "image/png", data: png.toString("base64") });
assert.match(up.world.map.background, new RegExp(`^/api/worlds/${id}/background\\?v=\\d+$`));
const img = await api(up.world.map.background);
assert.equal(img.type, "image/png");
assert.deepEqual(img.bytes, png);
assert.equal((await api(`/api/teacher/worlds/${id}/background`, B, "PUT", { type: "image/png", data: "AAAA" })).status, 404);

// ---------- Questions: the creator may save an unfinished set; the world becomes ready when it's complete ----------
const levels = ["fundamental", "medium", "hard"] as const;
const qs: Question[] = [];
let n = 1;
for (const l of saved.world.map.locations) {
  for (const lv of levels) {
    qs.push({
      id: `L-${String(n++).padStart(2, "0")}`, slot: l.id, level: lv, kind: "text",
      text: "What does this print?", code: "for (int i = 0; i < 3; i++) {\n\tSystem.out.print(i + \" \");\n}", answer: "0 1 2",
      explanation: "i takes the values 0, 1 and 2.",
    });
  }
}
let part = await api("/api/teacher/content/questions", A, "PUT", { theme: id, questions: qs.slice(0, 3) });
assert.equal(part.ok, true, "an unfinished set can be saved by the creator");
assert.equal(part.ready, false);
for (const pool of ["backup-living", "backup-treasure"]) {
  for (const lv of levels) {
    for (let k = 0; k < 2; k++) {
      qs.push({ id: `L-${String(n++).padStart(2, "0")}`, slot: pool, level: lv, kind: "choice", text: `How many times does the loop run? (${k})`, choices: ["3", "2", "4", "infinite"], answer: "3", explanation: "0, 1, 2." });
    }
  }
}
const full = await api("/api/teacher/content/questions", A, "PUT", { theme: id, questions: qs });
assert.equal(full.ok, true, JSON.stringify(full.setErrors));
assert.equal(full.ready, true, full.problems?.join(" | "));
assert.equal(full.questions[0].code, "for (int i = 0; i < 3; i++) {\n    System.out.print(i + \" \");\n}", "tabs become 4 spaces; lines kept");

// ---------- Which rooms can use it ----------
const avail = async (code?: string) => (await api(`/api/worlds/available${code ? `?classCode=${encodeURIComponent(code)}` : ""}`)).worlds.map((w: any) => w.name);
assert.deepEqual(await avail(), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown"], "without a class code: built-in worlds only");
assert.deepEqual(await avail(codeA), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown", "Loop Park"]);
{
  // The start screen shows each world's picture and line (built-in: their own; a teacher's: the uploaded picture)
  const full = (await api(`/api/worlds/available?classCode=${encodeURIComponent(codeA)}`)).worlds;
  assert.equal(full[0].background, "/maps/unit-circle/background.svg");
  assert.match(full[0].description, /tower clock/);
  assert.equal(full[0].accent, "#1f3a5f");
  const park = full.find((w: any) => w.name === "Loop Park");
  assert.match(park.background, new RegExp(`^/api/worlds/${id}/background\\?v=\\d+$`));
  assert.equal(park.description, "A park where every path is a loop.");
}
assert.deepEqual(await avail(codeB), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown"], "private: not for other teachers' classes");
await assert.rejects(new Client(URL).create("match", { name: "X", themeId: id }), /type the class code/);
await assert.rejects(new Client(URL).create("match", { name: "X", themeId: id, classCode: codeB }), /type the class code/);

const room = await new Client(URL).create("match", { name: "Ada", themeId: id, classCode: codeA });
await sleep(150);
assert.equal((room.state as any).themeName, "Loop Park");
assert.equal((await api(`/api/worlds/${id}/map`)).map.playground.name, "Public Park");
void room.leave();
// Typed answers, in a room where the player starts next to a location (test mode)
const loc = saved.world.map.locations[0];
const near = await new Client(URL).create("match", { name: "Bo", themeId: id, classCode: codeA, testSpawn: { x: loc.x + 40, y: loc.y } });
await sleep(150);
near.send("start");
await sleep(300);
near.send("open", { locationId: loc.id });
const q = await next<QuestionMsg>(near, "question");
assert.equal(q.kind, "text");
assert.match(q.code!, /^for \(int i = 0; i < 3; i\+\+\) \{\n    System/);
assert.match(q.reward, /\+1 supply|gold|living|snacks/i);
near.send("answer", { text: "   0  1 2 " });
const r1 = await next<ResultMsg>(near, "result");
assert.equal(r1.correct, true, "typed answers ignore extra spaces");
near.send("open", { locationId: loc.id });
await next<QuestionMsg>(near, "question");
near.send("answer", { text: "0, 1, 2" });
const r2 = await next<ResultMsg>(near, "result");
assert.equal(r2.correct, false);
assert.equal(r2.correctAnswer, "0 1 2");
void near.leave();

// ---------- Public: another teacher adds it and edits their own copy; the creator's fixes still reach them ----------
await api(`/api/teacher/worlds/${id}`, A, "PUT", { map: saved.world.map, visibility: "public" });
const listB = await api("/api/teacher/worlds", B);
assert.deepEqual(listB.public.map((w: any) => [w.name, w.isAdded]), [["Loop Park", false]]);
assert.deepEqual(await avail(codeB), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown"], "not until B adds it");
await api(`/api/teacher/worlds/${id}/add`, B, "POST");
assert.deepEqual(await avail(codeB), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown", "Loop Park"]);
assert.equal((await api(`/api/teacher/worlds/${id}`, B, "PUT", { map: saved.world.map })).status, 404, "B can't change the world");

const contentB = await api(`/api/teacher/content?theme=${id}`, B);
assert.equal(contentB.isOwner, false);
assert.equal(contentB.mine.questions, null);
assert.equal(contentB.names.treasure, "Gold");
const copyB: Question[] = structuredClone(contentB.defaults.questions);
copyB[0].text = "B's own wording";
assert.equal((await api("/api/teacher/content/questions", B, "PUT", { theme: id, questions: copyB.slice(1) })).ok, false, "B must keep a full set");
assert.equal((await api("/api/teacher/content/questions", B, "PUT", { theme: id, questions: copyB })).ok, true);
// A fixes question 2 (B never edited it) and question 1 (B did)
const fixed = structuredClone(qs);
fixed[0].text = "A's fix for 1";
fixed[1].text = "A's fix for 2";
assert.equal((await api("/api/teacher/content/questions", A, "PUT", { theme: id, questions: fixed })).ok, true);
const mineB = (await api(`/api/teacher/content?theme=${id}`, B)).mine.questions as Question[];
assert.equal(mineB[0].text, "B's own wording", "B's edit stays");
assert.equal(mineB[1].text, "A's fix for 2", "A's fix reaches what B didn't edit");

// Private again: B's classes lose it
await api(`/api/teacher/worlds/${id}`, A, "PUT", { map: saved.world.map, visibility: "private" });
assert.deepEqual(await avail(codeB), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown"]);
await assert.rejects(new Client(URL).create("match", { name: "X", themeId: id, classCode: codeB }), /type the class code/);

// Copies saved before this milestone (a full list) are read as changes
const originals: Question[] = contentB.defaults.questions;
const legacy = effectiveQuestions(originals, { questions: copyB, updatedAt: 0 })!;
assert.equal(legacy[0].text, "B's own wording");
assert.equal(legacy[1].text, originals[1].text);
assert.equal(legacy.length, originals.length);

// Unit Circle World is untouched by all this
assert.equal((await api("/api/teacher/content?theme=unit-circle", A)).defaults.questions.length, 54);

// Deleting
assert.equal((await api(`/api/teacher/worlds/${id}`, B, "DELETE")).status, 404);
assert.equal((await api(`/api/teacher/worlds/${id}`, A, "DELETE")).status, 200);
assert.equal((await api(`/api/worlds/${id}/map`)).status, 404);
assert.deepEqual(await avail(codeA), ["Unit Circle World", "Oops! Infinite Loops!", "Right on the Angle! - SOHCAHTOA Showdown"]);

console.log("world tests passed");
await sleep(200);
process.exit(0);
