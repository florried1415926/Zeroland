import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineServer, defineRoom } from "colyseus";
import { ConnectionTestRoom } from "./rooms/ConnectionTestRoom.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// The built web page (client/dist) is served by this same server in production.
const clientDist = path.resolve(here, "../../client/dist");
const port = Number(process.env.PORT ?? 2567);

const server = defineServer({
  rooms: {
    connection_test: defineRoom(ConnectionTestRoom),
  },
  express: (app) => {
    // Render checks this to know the server is alive.
    app.get("/healthz", (_req, res) => {
      res.json({ ok: true, time: Date.now() });
    });

    if (existsSync(clientDist)) {
      app.use(express.static(clientDist));
      // Page addresses such as /test are handled by the page itself.
      app.get(["/test", "/test/"], (_req, res) => {
        res.sendFile(path.join(clientDist, "index.html"));
      });
    } else {
      app.get("/", (_req, res) => {
        res.send("Zeroland server is running. Build the client to see the game page.");
      });
    }
  },
});

server.listen(port).then(() => {
  console.log(`Zeroland server listening on port ${port}`);
});
