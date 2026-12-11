// Load test: fills one room with simulated students who walk around and open
// questions the way a browser does, then reports lag and what each one saw.
//
// Usage: node scripts/loadtest.mjs [serverUrl] [players] [seconds]
// Example: node scripts/loadtest.mjs https://zeroland.onrender.com 30 60
import { createRequire } from "node:module";

const require = createRequire(new URL("../client/package.json", import.meta.url));
const { Client } = require("@colyseus/sdk");

const url = process.argv[2] ?? "http://localhost:2567";
const count = Number(process.argv[3] ?? 30);
const seconds = Number(process.argv[4] ?? 60);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

console.log(`Load test: ${count} players for ${seconds} s against ${url}`);
const t0 = Date.now();
const health = await fetch(`${url}/healthz`).then((r) => r.json());
console.log(`server reachable (${Date.now() - t0} ms):`, health.ok);

// Everyone joins one room, like a class
const joinTimes = [];
let t = Date.now();
const host = await new Client(url).create("match", { name: "Bot 1" });
joinTimes.push(Date.now() - t);
const code = host.roomId;
const rooms = [host];
await Promise.all(
  Array.from({ length: count - 1 }, async (_, i) => {
    await sleep(i * 40); // students don't all press Join in the same millisecond
    const s = Date.now();
    rooms.push(await new Client(url).joinById(code, { name: `Bot ${i + 2}` }));
    joinTimes.push(Date.now() - s);
  }),
);
await sleep(1000);
console.log(`room ${code}: ${rooms.length} joined; join time median ${pct(joinTimes, 50)} ms, slowest ${Math.max(...joinTimes)} ms`);
console.log(`players listed in the lobby: ${host.state.players.size}`);

host.send("start");
await sleep(1500);
console.log(`phase: ${host.state.phase}`);

// Each bot walks like a student: changes direction now and then, sends its position 15 times a second
const pings = [];
let questions = 0, denied = 0, corrections = 0, patches = 0;
const bots = rooms.map((room) => {
  room.onMessage("question", () => { questions++; room.send("close"); });
  room.onMessage("denied", () => denied++);
  room.onMessage("position", () => corrections++);
  room.onMessage("result", () => {});
  room.onMessage("invalid", () => {});
  room.onStateChange(() => patches++);
  const me = room.state.players.get(room.sessionId);
  return { room, x: me.x, y: me.y, angle: Math.random() * Math.PI * 2 };
});

const endAt = Date.now() + seconds * 1000;
const loops = bots.map(async (bot, i) => {
  await sleep(i * 7);
  let tick = 0;
  while (Date.now() < endAt) {
    tick++;
    if (Math.random() < 0.03) bot.angle += (Math.random() - 0.5) * 2.5;
    const server = bot.room.state.players.get(bot.room.sessionId);
    // Follow the server's position (it pushes players out of obstacles)
    if (server && Math.hypot(server.x - bot.x, server.y - bot.y) > 40) { bot.x = server.x; bot.y = server.y; bot.angle += Math.PI / 2; }
    bot.x = Math.min(2300, Math.max(100, bot.x + Math.cos(bot.angle) * 18));
    bot.y = Math.min(1700, Math.max(100, bot.y + Math.sin(bot.angle) * 18));
    if (bot.x <= 100 || bot.x >= 2300 || bot.y <= 100 || bot.y >= 1700) bot.angle += Math.PI;
    bot.room.send("move", { x: bot.x, y: bot.y });
    if (tick % 45 === 0) bot.room.send("open", { locationId: `loc-${[30, 45, 60, 120, 135, 150, 210, 225, 240, 300, 315, 330][tick % 12]}` });
    if (tick % 30 === 0) bot.room.ping((ms) => pings.push(ms));
    await sleep(66);
  }
});
const progress = setInterval(() => {
  const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
  console.log(`  ${left}s left · round trip median ${pct(pings, 50)} ms, 95% under ${pct(pings, 95)} ms · server corrections ${corrections}`);
}, 15000);
await Promise.all(loops);
clearInterval(progress);

// Does everyone see everyone?
const sees = rooms.map((r) => r.state.players.size);
console.log("\nResults");
console.log(`  players each bot sees: min ${Math.min(...sees)}, max ${Math.max(...sees)} (should be ${count})`);
console.log(`  round trip: median ${pct(pings, 50)} ms, 95% under ${pct(pings, 95)} ms, worst ${Math.max(...pings)} ms (${pings.length} samples)`);
console.log(`  state updates received per bot per second: ${(patches / rooms.length / seconds).toFixed(1)}`);
console.log(`  questions opened: ${questions}, refused (too far etc.): ${denied}, position corrections: ${corrections}`);
console.log(`  clock: ${(host.state.remainingMs / 1000).toFixed(0)} s left`);

await Promise.all(rooms.map((r) => r.leave()));
process.exit(0);
