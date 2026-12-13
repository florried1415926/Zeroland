// Each teacher's own questions and settings: the checks, saving, resetting, and rooms with their class codes
// using them (other rooms keep the originals). Run from server/: npx tsx src/content.test.ts
process.env.ZEROLAND_TEST = "1";

import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { defineServer, defineRoom } from "colyseus";
import { MatchRoom } from "./rooms/MatchRoom.js";
import { loadTheme, type Question } from "./content.js";
import { registerApi } from "./api.js";
import { useMemoryStoreForTests } from "./results.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { anglesIn, checkSettings } from "./teacherContent.js";
import type { QuestionMsg } from "../../shared/protocol.js";

const PORT = 2593;
const URL = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const theme = loadTheme("unit-circle");
const { playground } = theme.map;
const near = (id: string) => {
  const l = theme.map.locations.find((x) => x.id === id)!;
  const d = Math.hypot(l.x - playground.x, l.y - playground.y);
  return { x: l.x - ((l.x - playground.x) / d) * 50, y: l.y - ((l.y - playground.y) / d) * 50 };
};
useMemoryStoreForTests();
const server = defineServer({
  rooms: { match: defineRoom(MatchRoom) },
  express: (app: any) => registerApi(app),
  greet: false,
  logger: { info() {}, warn() {}, error() {}, debug() {} },
} as any);
await server.listen(PORT);

const api = async (path: string, who: string, method = "GET", body?: unknown): Promise<any> => {
  const res = await fetch(URL + path, {
    method,
    headers: { authorization: `Bearer test:${who}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...((await res.json()) as object) };
};
function next<T>(room: Room, type: string, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${type}" message`)), ms);
    const off = room.onMessage(type, (m: T) => { clearTimeout(timer); off(); resolve(m); });
  });
}
const DENG = "deng@school.org";
const OTHER = "other@school.org";
const clone = <T,>(x: T): T => structuredClone(x);

// ---------- Angle reading ----------
assert.deepEqual(anglesIn("Find cos(3π/4) and sin(−7π/4), 315°, -45° and π"), [135, 45, 180, 315, 315]);
assert.deepEqual(anglesIn("11π/6 and 17π/4"), [330, 45], "a longer number isn't a shorter angle");

// ---------- Settings checks ----------
assert.deepEqual(checkSettings(DEFAULT_SETTINGS).errors, []);
const bad = (patch: object) => checkSettings({ ...clone(DEFAULT_SETTINGS), ...patch }).errors.join(" ");
assert.match(bad({ checkpointSeconds: [120, 360, 240] }), /in order/);
assert.match(bad({ checkpointSeconds: [120, 240, 410] }), /Checkpoint 3 \(0:10\) must come before the teleport \(0:15\)/);
assert.match(bad({ warningSeconds: 410 }), /warning \(0:10\) must come before the teleport/);
assert.match(bad({ teleportSeconds: 420 }), /teleport must be a clock time during the match/);
assert.match(bad({ supplyPenalty: -1 }), /Supply penalty/);
assert.match(bad({ startingLiving: 2.5 }), /Starting living points/);
assert.match(bad({ matchSeconds: 60 }), /Match length/);

// ---------- A teacher's class, and their own copy ----------
const cls = await api("/api/teacher/classes", DENG, "POST", { name: "Period 1" });
const code = cls.class.shown;
const content = await api("/api/teacher/content?theme=unit-circle", DENG);
assert.equal(content.mine.questions, null, "starts with the originals");
assert.equal(content.defaults.questions.length, 54);
assert.equal(content.locations.length, 12);

// Settings: a refused save, then a good one
const refused = await api("/api/teacher/content/settings", DENG, "PUT", { settings: { ...DEFAULT_SETTINGS, warningSeconds: 999 } });
assert.equal(refused.ok, false);
assert.ok(refused.errors.length);
const mySettings = { ...clone(DEFAULT_SETTINGS), startingLiving: 15, matchSeconds: 300, checkpointSeconds: [60, 120, 240], shelterCheckSeconds: 240, warningSeconds: 240, teleportSeconds: 285 };
mySettings.points.treasure = [10, 20, 30];
assert.equal((await api("/api/teacher/content/settings", DENG, "PUT", { settings: mySettings })).ok, true);

// Questions: edit UC-04 (water π/4, fundamental) and add a treasure backup
const mine: Question[] = clone(content.defaults.questions);
const uc04 = mine.find((q) => q.id === "UC-04")!;
uc04.text = "What is cos(0)?";
uc04.choices = ["1", "0", "−1", "1/2"];
mine.push({ id: "T-B01", slot: "backup-treasure", level: "medium", kind: "math", text: "Find sin(5π/6).", answer: "1/2", explanation: "Quadrant II, reference angle π/6." });

// Problems are refused, with reasons
const broken = clone(mine);
broken.find((q) => q.id === "UC-02")!.answer = "0.707";
broken.find((q) => q.id === "UC-05")!.choices = ["5π/3", "5π/3", "4π/3", "π/3"];
const noBackups = broken.filter((q) => !(q.slot === "backup-living" && q.level === "hard")).slice();
const checked = await api("/api/teacher/content/questions", DENG, "PUT", { questions: noBackups.filter((q) => q.id !== "UC-36") });
assert.equal(checked.ok, false);
const errs = (id: string) => checked.checks.find((c: any) => c.id === id).errors.join(" ");
assert.match(errs("UC-02"), /no decimals/);
assert.match(errs("UC-05"), /all be different/);
assert.ok(checked.setErrors.some((e: string) => /11π\/6 \(shelter\) needs exactly one hard question \(it has 0\)/.test(e)), checked.setErrors.join("|"));
assert.ok(checked.setErrors.some((e: string) => /at least 2 hard backup questions for food, water and shelter/.test(e)));
assert.equal((await api("/api/teacher/content?theme=unit-circle", DENG)).mine.questions, null, "nothing saved");

// The own-angle warning (a warning, not a refusal) and the backup's "don't ask here" list
const check = await api("/api/teacher/content/questions/check", DENG, "POST", {
  questions: mine.map((q) => (q.id === "UC-01" ? { ...q, text: "What is sin(π/6)?", choices: ["1/2", "√3/2", "√2/2", "1"] } : q)),
});
assert.match(check.checks.find((c: any) => c.id === "UC-01").warnings.join(" "), /own angle/);
assert.deepEqual(check.questions.find((q: Question) => q.id === "T-B01").avoidAt, ["loc-150"]);

const saved = await api("/api/teacher/content/questions", DENG, "PUT", { questions: mine });
assert.equal(saved.ok, true, JSON.stringify(saved.setErrors ?? saved.checks?.filter((c: any) => c.errors.length)));
assert.equal(saved.questions.length, 55);

// ---------- Rooms: the teacher's class uses the teacher's copy; others keep the originals ----------
const askAtLoc45 = async (room: Room) => {
  room.send("open", { locationId: "loc-45" });
  return (await next<QuestionMsg>(room, "question")).text;
};
const mineRoom = await new Client(URL).create("match", { name: "A", classCode: code, testSpawn: near("loc-45") });
const plainRoom = await new Client(URL).create("match", { name: "B", testSpawn: near("loc-45") });
await sleep(200);
const S = (r: Room) => r.state as any;
assert.equal(S(mineRoom).remainingMs, 300_000, "5-minute match");
assert.equal(S(mineRoom).players.get(mineRoom.sessionId).living, 15);
assert.deepEqual([...S(mineRoom).checkpointsLeftMs], [240_000, 180_000, 60_000], "checkpoints at 4:00, 3:00, 1:00");
assert.equal(S(plainRoom).remainingMs, 420_000);
assert.equal(S(plainRoom).players.get(plainRoom.sessionId).living, 10);
mineRoom.send("start");
plainRoom.send("start");
await sleep(300);
assert.equal(await askAtLoc45(mineRoom), "What is cos(0)?");
assert.equal(await askAtLoc45(plainRoom), "What is sin(π/6)?");

// Another teacher can't see or change this teacher's copy
const other = await api("/api/teacher/content?theme=unit-circle", OTHER);
assert.equal(other.mine.questions, null);
assert.equal(other.mine.settings, null);

// Reset: back to the originals (new rooms only)
assert.equal((await api("/api/teacher/content/questions", DENG, "DELETE")).status, 200);
const afterReset = await api("/api/teacher/content?theme=unit-circle", DENG);
assert.equal(afterReset.mine.questions, null);
assert.equal(afterReset.mine.settings.startingLiving, 15, "settings stay until reset separately");
assert.equal((await api("/api/teacher/content/settings", DENG, "DELETE")).status, 200);
assert.equal((await api("/api/teacher/content?theme=unit-circle", DENG)).mine.settings, null);
const fresh = await new Client(URL).create("match", { name: "C", classCode: code, testSpawn: near("loc-45") });
await sleep(200);
assert.equal(S(fresh).remainingMs, 420_000);
fresh.send("start");
await sleep(300);
assert.equal(await askAtLoc45(fresh), "What is sin(π/6)?");

console.log("content tests passed");
for (const r of [mineRoom, plainRoom, fresh]) void r.leave();
await sleep(200);
process.exit(0);
