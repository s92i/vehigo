import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import { createUserPresenceStore } from "../user-presence.js";
import { createSocketServer } from "../socket-server.js";

const require = createRequire(import.meta.url);
const { io } = require("../../front/node_modules/socket.io-client");
dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

// Explicit opt-in: npm run test:db. Uses a unique, temporary collection only.
test("persists socket presence and movement in MongoDB", { timeout: 30000 }, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required for the database test.");
  const collectionName = `codex_socket_check_${randomUUID().replaceAll("-", "")}`;
  let Model;
  let service;
  const clients = [];
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, autoIndex: false });
    Model = mongoose.model("SocketCheck", User.schema, collectionName);
    await Model.createCollection();
    await Model.collection.createIndex({ location: "2dsphere" });
    const user = await Model.create({});
    const userId = user.id;
    const presence = createUserPresenceStore(Model);
    service = createSocketServer({
      presence,
      resolveUser: async () => userId,
      logger: { info() {}, error() {} },
    });
    service.server.listen(0, "127.0.0.1");
    await once(service.server, "listening");
    const url = `http://127.0.0.1:${service.server.address().port}`;
    for (let index = 0; index < 2; index++) {
      const socket = io(url, { autoConnect: false, forceNew: true, transports: ["websocket"], reconnection: false });
      clients.push(socket);
      const ready = once(socket, "connect");
      socket.connect();
      await ready;
      assert.equal((await socket.timeout(5000).emitWithAck("identity", { userId })).ok, true);
      const stored = await Model.findById(userId).lean();
      assert.equal(stored.isOnline, true);
      assert.equal(stored.socketId, socket.id);
      const result = await socket.timeout(5000).emitWithAck("location:update", {
        longitude: 10 + index, latitude: 50 + index,
      });
      assert.equal(result.ok, true);
    }
    let stored = await Model.findById(userId).lean();
    assert.deepEqual(stored.location, { type: "Point", coordinates: [11, 51] });
    for (const socket of [...clients].reverse()) {
      const closed = once(service.io.sockets.sockets.get(socket.id), "disconnect");
      socket.disconnect();
      await closed;
      await service.drain();
      stored = await Model.findById(userId).lean();
      assert.equal(stored.isOnline, clients[0].connected);
      assert.equal(stored.socketId, clients[0].id ?? null);
    }
    assert.deepEqual(stored.location, { type: "Point", coordinates: [11, 51] });
  } finally {
    for (const client of clients) client.disconnect();
    if (service) {
      await new Promise((resolve) => service.io.close(resolve));
      await service.drain();
    }
    if (Model && mongoose.connection.readyState === 1) {
      assert.equal(Model.collection.name, collectionName);
      await Model.collection.drop();
    }
    await mongoose.disconnect();
  }
});
