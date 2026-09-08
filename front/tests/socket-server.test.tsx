// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import { once } from "node:events";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createSocketServer } from "../../server/socket-server.js";

let authServer: http.Server;
let service: ReturnType<typeof createSocketServer>;
let frontendUrl: string;
let socketUrl: string;
let authAvailable: boolean;
let clients: Socket[];
let presence: {
  setOnline: Mock<(userId: string, socketId: string) => Promise<void>>;
  setOffline: Mock<(userId: string, socketId: string) => Promise<void>>;
  updateLocation: Mock<(userId: string, coordinates: number[]) => Promise<void>>;
  initialize: Mock<() => Promise<void>>;
};
let stored: { isOnline: boolean; socketId: string | null; location?: { type: string; coordinates: number[] } };

async function listen(server: http.Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  clients = [];
  authAvailable = true;
  stored = { isOnline: false, socketId: null };
  presence = {
    setOnline: vi.fn(async (_userId: string, socketId: string) => { Object.assign(stored, { isOnline: true, socketId }); }),
    setOffline: vi.fn(async (_userId: string, socketId: string) => {
      if (stored.socketId === socketId) Object.assign(stored, { isOnline: false, socketId: null });
    }),
    updateLocation: vi.fn(async (_userId: string, coordinates: number[]) => {
      stored.location = { type: "Point", coordinates };
    }),
    initialize: vi.fn(),
  };
  // Real HTTP session service fixture: only a verified cookie yields a user.
  authServer = http.createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (!authAvailable || request.url !== "/api/auth/session") {
      response.writeHead(503).end("{}");
      return;
    }
    response.end(JSON.stringify(request.headers.cookie === "session=valid"
      ? { user: { id: "user-1" } } : {}));
  });
  frontendUrl = await listen(authServer);
  service = createSocketServer({ frontendUrl, presence, logger: { info: vi.fn(), error: vi.fn() } as unknown as Console });
  socketUrl = await listen(service.server);
});

afterEach(async () => {
  for (const socket of clients) socket.disconnect();
  await new Promise<void>((resolve) => service.io.close(() => resolve()));
  await service.drain();
  await new Promise<void>((resolve) => authServer.close(() => resolve()));
});

function client(cookie?: string, transports = ["polling", "websocket"], origin = frontendUrl) {
  const socket = connect(socketUrl, {
    autoConnect: false, forceNew: true, reconnection: false, transports,
    extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
  });
  clients.push(socket);
  return socket;
}

async function connected(socket: Socket) {
  const ready = new Promise<void>((resolve) => socket.once("connect", resolve));
  socket.connect();
  await ready;
  return socket;
}

describe("socket server integration", () => {
  it("accepts polling and WebSocket connections and acknowledges verified identity", async () => {
    for (const transport of ["polling", "websocket"]) {
      const socket = await connected(client("session=valid", [transport]));
      expect(await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" }))
        .toEqual({ ok: true, userId: "user-1", socketId: socket.id });
      expect(service.io.sockets.adapter.rooms.get("user:user-1")?.has(socket.id!)).toBe(true);
      expect(stored).toMatchObject({ isOnline: true, socketId: socket.id });
    }
  });

  it("allows guests to connect but rejects unauthenticated, malformed and forged identities", async () => {
    const guest = await connected(client());
    expect(await guest.timeout(1000).emitWithAck("identity", { userId: "user-1" }))
      .toMatchObject({ ok: false });
    const expired = await connected(client("session=expired"));
    expect(await expired.timeout(1000).emitWithAck("identity", { userId: "user-1" }))
      .toMatchObject({ ok: false });
    const signedIn = await connected(client("session=valid"));
    for (const data of [null, {}, { userId: "someone-else" }, { userId: 1 }]) {
      expect(await signedIn.timeout(1000).emitWithAck("identity", data)).toMatchObject({ ok: false });
    }
    expect(service.io.sockets.adapter.rooms.get("user:user-1")).toBeUndefined();
    expect(presence.setOnline).not.toHaveBeenCalled();
  });

  it("cleans rooms per connection without disconnecting another tab", async () => {
    const first = await connected(client("session=valid"));
    const second = await connected(client("session=valid"));
    for (const socket of [first, second]) {
      await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" });
    }
    const closed = once(service.io.sockets.sockets.get(first.id!)!, "disconnect");
    first.disconnect();
    await closed;
    await service.drain();
    expect(service.io.sockets.adapter.rooms.get("user:user-1")).toEqual(new Set([second.id]));
    expect(stored).toMatchObject({ isOnline: true, socketId: second.id });
    const lastClosed = once(service.io.sockets.sockets.get(second.id!)!, "disconnect");
    second.disconnect();
    await lastClosed;
    await service.drain();
    expect(service.io.sockets.adapter.rooms.get("user:user-1")).toBeUndefined();
    expect(stored).toMatchObject({ isOnline: false, socketId: null });
  });

  it("reestablishes identity after losing the underlying connection", async () => {
    const socket = client("session=valid");
    socket.io.reconnection(true);
    socket.io.reconnectionDelay(10);
    socket.on("connect", () => socket.emit("identity", { userId: "user-1" }));
    await connected(socket);
    const previousId = socket.id;
    const reconnected = new Promise<void>((resolve) => socket.once("connect", resolve));
    socket.io.engine.close();
    await reconnected;
    expect(socket.id).not.toBe(previousId);
    await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" });
    expect(service.io.sockets.adapter.rooms.get("user:user-1")).toEqual(new Set([socket.id]));
    expect(stored).toMatchObject({ isOnline: true, socketId: socket.id });
  });

  it("saves GeoJSON using only the verified user and retains the last location offline", async () => {
    const socket = await connected(client("session=valid"));
    const data = { longitude: 78.532, latitude: 25.431, userId: "someone-else" };
    expect(await socket.timeout(1000).emitWithAck("location:update", data)).toMatchObject({ ok: false });
    await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" });
    expect(await socket.timeout(1000).emitWithAck("location:update", data)).toEqual({ ok: true });
    expect(presence.updateLocation).toHaveBeenCalledWith("user-1", [78.532, 25.431]);
    const closed = once(service.io.sockets.sockets.get(socket.id!)!, "disconnect");
    socket.disconnect();
    await closed;
    await service.drain();
    expect(stored).toEqual({ isOnline: false, socketId: null, location: { type: "Point", coordinates: [78.532, 25.431] } });
  });

  it("rejects guest locations, invalid coordinates, and excessive updates", async () => {
    const guest = await connected(client());
    expect(await guest.timeout(1000).emitWithAck("location:update", { longitude: 0, latitude: 0 })).toMatchObject({ ok: false });
    const socket = await connected(client("session=valid"));
    await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" });
    for (const data of [null, {}, { longitude: "10", latitude: 10 }, { longitude: 181, latitude: 0 }, { longitude: 0, latitude: -91 }, { longitude: Infinity, latitude: NaN }]) {
      expect(await socket.timeout(1000).emitWithAck("location:update", data)).toMatchObject({ ok: false });
    }
    expect(presence.updateLocation).not.toHaveBeenCalled();
    expect(await socket.timeout(1000).emitWithAck("location:update", { longitude: 0, latitude: 0 })).toEqual({ ok: true });
    expect(await socket.timeout(1000).emitWithAck("location:update", { longitude: 1, latitude: 1 })).toMatchObject({ ok: false });
    expect(presence.updateLocation).toHaveBeenCalledOnce();
  });

  it("reports database failures and allows identity to be retried", async () => {
    presence.setOnline.mockRejectedValueOnce(new Error("database unavailable"));
    const socket = await connected(client("session=valid"));
    expect(await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" })).toMatchObject({ ok: false });
    expect(service.io.sockets.adapter.rooms.get("user:user-1")).toBeUndefined();
    expect(await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" })).toMatchObject({ ok: true });
    presence.updateLocation.mockRejectedValueOnce(new Error("database unavailable"));
    expect(await socket.timeout(1000).emitWithAck("location:update", { longitude: 0, latitude: 0 })).toMatchObject({ ok: false });
    expect(stored.location).toBeUndefined();
  });

  it("clears presence when a connection closes during its identity database write", async () => {
    let finishWrite!: () => void;
    let started!: () => void;
    const writing = new Promise<void>((resolve) => { started = resolve; });
    presence.setOnline.mockImplementationOnce(async (_userId: string, socketId: string) => {
      started();
      await new Promise<void>((resolve) => { finishWrite = resolve; });
      Object.assign(stored, { isOnline: true, socketId });
    });
    const socket = await connected(client("session=valid"));
    socket.emit("identity", { userId: "user-1" });
    await writing;
    const closed = once(service.io.sockets.sockets.get(socket.id!)!, "disconnect");
    socket.disconnect();
    await closed;
    finishWrite();
    await service.drain();
    expect(stored).toEqual({ isOnline: false, socketId: null });
  });

  it("moves the stored socket ID back to another tab when the newest tab closes", async () => {
    const first = await connected(client("session=valid"));
    const second = await connected(client("session=valid"));
    for (const socket of [first, second]) await socket.timeout(1000).emitWithAck("identity", { userId: "user-1" });
    const closed = once(service.io.sockets.sockets.get(second.id!)!, "disconnect");
    second.disconnect();
    await closed;
    await service.drain();
    expect(stored).toEqual({ isOnline: true, socketId: first.id });
  });

  it("fails closed when the session service is unavailable", async () => {
    authAvailable = false;
    const socket = client("session=valid");
    const rejected = new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    socket.connect();
    expect((await rejected).message).toContain("Unable to verify login session");
    expect(service.io.sockets.sockets.size).toBe(0);
  });

  it("sets credentialed CORS headers and rejects other browser origins on both transports", async () => {
    const response = await fetch(`${socketUrl}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: frontendUrl },
    });
    expect(response.headers.get("access-control-allow-origin")).toBe(frontendUrl);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    for (const transport of ["polling", "websocket"]) {
      const socket = client(undefined, [transport], "https://untrusted.example");
      const rejected = new Promise<Error>((resolve) => socket.once("connect_error", resolve));
      socket.connect();
      await rejected;
      expect(socket.connected).toBe(false);
    }
  });
});
