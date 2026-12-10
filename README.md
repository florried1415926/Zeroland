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
