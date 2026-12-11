# Zeroland

A browser-based multiplayer math and computer science game for one high school class (about 30 players per room). The rules are in the Zeroland Game Rules Spec doc.

## Project layout

| Folder | What it is |
| --- | --- |
| `client/` | The web page students open: Vite + React, with Phaser drawing the game map |
| `server/` | The game server: Node.js + Colyseus. Runs the timer, checks answers, keeps scores |
| `shared/` | Code and data used by both the page and the server: map data (`shared/maps/`), movement and collision rules |
| `tools/` | Generators, such as the Unit Circle World map script |
| `scripts/` | Helper scripts, such as the simulated-player load test |

In production the server also serves the built web page, so everything runs as one Render web service at one address.

## Milestone 8: ending and ceremony

| Time played | Clock shows | What happens |
| --- | --- | --- |
| 6:00 | 1:00 | Warning: head back to the gathering area (a pulsing banner with the teleport countdown, and an arrow beside each player pointing there). No new questions; questions already open can still be answered. |
| 6:45 | 0:15 | Everyone is teleported around the gathering area; unfinished questions are cancelled; scores are locked. |

The ceremony then runs on the server's clock: "counting the scores" (5 s), then third, second and first place are revealed one at a time (10 s each) as those players walk up to their podium step, with confetti for the winner, then the full leaderboard with each player's own row highlighted. Ranking is by living + treasure; tied players share a rank (1, 1, 3) and a podium step. The host can skip to the results, and **Play again with this room** takes everyone back to the lobby with scores reset.

## Milestone 6: survival rules

Times in the rules are time played; the on-screen clock counts down from 7:00.

| Time played | Clock shows | What happens |
| --- | --- | --- |
| 2:00 | 5:00 | Checkpoint: uses 1 supply, or −3 living without one |
| 4:00 | 3:00 | Checkpoint |
| 6:00 | 1:00 | Checkpoint, plus −3 living for anyone who never found shelter |

Living points never go below 0. A deduction that leaves a player at 0 locks treasure until they answer any food, water or shelter question (even a 0-point one). The score panel shows the next checkpoint in clock time and what it will do; a card explains each checkpoint as it happens. Values are in `server/src/settings.ts`.

## Milestone 5: reconnecting and load test

- **A dropped connection keeps the player's place.** The server holds it for the rest of the match (30 s in the lobby). The page retries by itself for a few minutes and shows "Connection lost. Reconnecting…"; others see the player faded meanwhile. Score, progress, position and any open question come back.
- **Reloading or reopening the page goes straight back into the match** (the page remembers the match for 3 hours, until the player leaves on purpose).
- **Load test:** `npm run loadtest -- <serverUrl> 30 60` fills one room with 30 simulated students who walk around and open questions, then reports join times, round-trip lag and whether everyone sees everyone. With 30 players the server used about 3% of one processor core (measured on a 2.1 GHz Xeon); Render's free plan gives 0.1 of a core.

## Milestone 4: rooms with codes

The main page (`/`) asks for a name, then either **Create a room** (after picking a world) or **Join** with a 5-letter room code (no I, L or O). The room's lobby shows the code and everyone who has joined; repeated names get a number (Alex, Alex 2) and each player gets a different color. Only the host (the creator) can start; if the host leaves the lobby, the next player to have joined becomes host. Once the match starts the room is locked, players are spread over open ground, and everyone sees everyone else move. Each room is its own match with its own clock and scores.

## Milestone 3: a practice match

In a match, the server runs the clock, checks every answer and keeps every score:

- Walk to a location and press **E** (or click it) to open its next question: fundamental, then medium, then hard.
- Multiple-choice questions have their options shuffled for each student. Exact-math questions have a π, √, ° keypad; typing `pi`, `sqrt` or `deg` works too, and decimals are refused.
- A wrong answer shows the correct one and its explanation; the next try is a backup question at the same level that never uses that location's angle.
- Points follow the rules spec (`server/src/settings.ts`): food and water 0/+4/+5 living plus a supply, shelter 0/+4/+5 living (the first gives shelter), treasure +4/+5/+6.
- Checkpoint deductions (Milestone 6) and the return-and-ceremony ending (Milestone 8) are not in yet.

Questions live in `shared/questions/unit-circle.json`, written by `tools/questions/export_unit_circle.py` from the approved bank (it checks every answer with SymPy first). `npm test` runs the movement, answer-checker and full-match tests.

## Milestone 2: map and movement

The site's main page (`/`) shows Unit Circle World. One player spawns at a random open spot and moves with the arrow keys or WASD; lakes, rocks and trees block movement. The camera follows the player and shows about an eighth of the map (`VIEW_W`/`VIEW_H` in `client/src/game/WorldScene.ts`). Walking up to a location turns its angle label into a banner such as "Water at π/3".

The map picture, icons and map data (locations, playground, obstacle circles) come from `tools/make_unit_circle_map.py` (`npm run map`). Movement rules are tested with `npm test`.

## Milestone 1: connection test (`/test`)

Opening `/test` runs three checks and shows how many devices are connected:

1. **Reach the server:** an ordinary web request to `/healthz`.
2. **Open a live game connection:** a WebSocket connection into a test room. If step 1 passes but this fails, the school network is blocking WebSockets.
3. **Measure connection speed:** round-trip time through the game room.

## Run it on a computer

Needs Node.js 22 or newer.

```bash
npm run build      # install and build client + server
npm start          # serves http://localhost:2567
```

For development with live reload, run `npm run dev:server` and `npm run dev:client` in two terminals, then open the address Vite prints.

Simulate 30 devices: `npm run loadtest -- http://localhost:2567 30`

## Deploy on Render

1. In Render, choose **New → Web Service** and pick this repository.
2. Settings: language **Node**, branch **main**, build command `npm run build`, start command `npm start`, instance type **Free**. Under Advanced, set the health check path to `/healthz`. (`render.yaml` holds the same settings for Render's Blueprint option.)
3. Every push to `main` redeploys automatically.
4. On the free plan the service sleeps after 15 minutes without traffic and takes about a minute to wake. Open the site a couple of minutes before class.
