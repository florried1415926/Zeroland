# Zeroland

A browser-based multiplayer math and computer science game for one high school class (about 30 players per room). The rules are in the Zeroland Game Rules Spec doc.

## Project layout

| Folder | What it is |
| --- | --- |
| `client/` | The web page students open: Vite + React (Phaser is added in Milestone 2) |
| `server/` | The game server: Node.js + Colyseus. Runs the timer, checks answers, keeps scores |
| `scripts/` | Helper scripts, such as the simulated-player load test |

In production the server also serves the built web page, so everything runs as one Render web service at one address.

## Milestone 1: connection test

Opening the site runs three checks and shows how many devices are connected:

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
