// Simulates many devices opening the connection test.
// Usage: node scripts/loadtest.mjs [serverUrl] [count]
// Example: node scripts/loadtest.mjs http://localhost:2567 30
import { createRequire } from "node:module";

const require = createRequire(new URL("../client/package.json", import.meta.url));
const { Client } = require("@colyseus/sdk");

const url = process.argv[2] ?? "http://localhost:2567";
const count = Number(process.argv[3] ?? 30);

const health = await fetch(`${url}/healthz`).then((r) => r.json());
console.log("healthz:", health);

const rooms = [];
for (let i = 0; i < count; i++) {
  const client = new Client(url);
  rooms.push(await client.joinOrCreate("connection_test", { device: `bot-${i + 1}` }));
}

const roomIds = new Set(rooms.map((r) => r.roomId));
await new Promise((r) => setTimeout(r, 500));
const seen = rooms.map((r) => r.state.players.size);
console.log(`joined: ${rooms.length}, rooms used: ${roomIds.size}, players seen by first/last bot: ${seen[0]}/${seen.at(-1)}`);

const rtts = await Promise.all(rooms.map((room) => new Promise((resolve) => {
  const sentAt = performance.now();
  const off = room.onMessage("echo", () => { off(); resolve(performance.now() - sentAt); });
  room.send("echo", sentAt);
})));
rtts.sort((a, b) => a - b);
console.log(`echo round trip median: ${rtts[Math.floor(rtts.length / 2)].toFixed(1)} ms, max: ${rtts.at(-1).toFixed(1)} ms`);

await rooms[0].leave();
await new Promise((r) => setTimeout(r, 300));
console.log(`after one leaves, others see: ${rooms[1].state.players.size}`);

await Promise.all(rooms.slice(1).map((r) => r.leave()));
process.exit(0);
