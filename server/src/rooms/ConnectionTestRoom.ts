import { Room, type Client } from "colyseus";
import { schema, t, type SchemaType } from "@colyseus/schema";

// Milestone 1: a single shared room used only to prove that browsers on the
// school network can hold a live connection to the game server.

export const TestPlayer = schema({
  device: t.string(),
  joinedAt: t.number(),
}, "TestPlayer");
export type TestPlayer = SchemaType<typeof TestPlayer>;

export const ConnectionTestState = schema({
  players: t.map(TestPlayer),
  serverStartedAt: t.number(),
}, "ConnectionTestState");
export type ConnectionTestState = SchemaType<typeof ConnectionTestState>;

const serverStartedAt = Date.now();

export class ConnectionTestRoom extends Room<{ state: ConnectionTestState }> {
  maxClients = 200;

  onCreate() {
    this.setState(new ConnectionTestState());
    this.state.serverStartedAt = serverStartedAt;

    // Echo: lets the page measure a full round trip through the game room.
    this.onMessage("echo", (client, sentAt: number) => {
      client.send("echo", sentAt);
    });
  }

  onJoin(client: Client, options?: { device?: string }) {
    const player = new TestPlayer();
    player.device = String(options?.device ?? "unknown").slice(0, 60);
    player.joinedAt = Date.now();
    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
  }
}
