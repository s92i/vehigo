import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import { createUserPresenceStore } from "./user-presence.js";

/** Verify cookies with Auth.js, which owns the session and its signing secret. */
export async function resolveSessionUser(frontendOrigin, cookie) {
  if (!cookie) return null;

  const response = await fetch(new URL("/api/auth/session", frontendOrigin), {
    headers: { cookie },
    signal: AbortSignal.timeout(5000),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Session service returned ${response.status}`);

  const session = await response.json();
  return typeof session?.user?.id === "string" && session.user.id
    ? session.user.id
    : null;
}

export function createSocketServer({
  frontendUrl = "http://localhost:3000",
  resolveUser = resolveSessionUser,
  logger = console,
  presence = createUserPresenceStore(),
} = {}) {
  const frontendOrigin = new URL(frontendUrl).origin;
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: frontendOrigin, credentials: true },
    // CORS alone does not restrict WebSocket handshakes.
    allowRequest: (request, callback) => {
      callback(null, !request.headers.origin || request.headers.origin === frontendOrigin);
    },
  });

  app.get("/health", (_request, response) => response.json({ status: "ok" }));

  // Serialize writes per account so reconnects, tabs, and disconnects cannot
  // overtake an in-flight database write for the same user.
  const pending = new Map();
  function enqueue(userId, operation) {
    const task = (pending.get(userId) || Promise.resolve()).then(operation);
    const settled = task.catch(() => {}).finally(() => {
      if (pending.get(userId) === settled) pending.delete(userId);
    });
    pending.set(userId, settled);
    return task;
  }

  async function drain() {
    while (pending.size) await Promise.all([...pending.values()]);
  }

  io.use(async (socket, next) => {
    try {
      socket.data.userId = await resolveUser(frontendOrigin, socket.request.headers.cookie);
      next();
    } catch (error) {
      logger.error("[socket] Session verification failed:", error.message);
      next(new Error("Unable to verify login session. Please try again."));
    }
  });

  io.on("connection", (socket) => {
    logger.info("[socket] Connected:", socket.id);

    socket.on("identity", (data, acknowledge) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      const userId = socket.data.userId;
      if (!userId || data?.userId !== userId) {
        reply({ ok: false, message: "Identity must match the authenticated session." });
        return;
      }

      socket.data.identityAttempted = true;
      void enqueue(userId, async () => {
        if (!socket.connected) return;
        await presence.setOnline(userId, socket.id);
        socket.data.identified = true;
        if (!socket.connected) return; // Queued disconnect will clear this write.
        await socket.join(`user:${userId}`);
        logger.info("[socket] Identity:", { userId, socketId: socket.id });
        reply({ ok: true, userId, socketId: socket.id });
      }).catch((error) => {
        logger.error("[socket] Presence update failed:", error.message);
        reply({ ok: false, message: "Unable to save online status. Please try again." });
      });
    });

    socket.on("location:update", (data, acknowledge) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      const userId = socket.data.userId;
      if (!userId || !socket.data.identified) {
        reply({ ok: false, message: "Confirm your identity before updating location." });
        return;
      }
      const { longitude, latitude } = data || {};
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)
        || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
        reply({ ok: false, message: "A valid longitude and latitude are required." });
        return;
      }
      // Bound write frequency even if a client bypasses the browser throttle.
      if (Date.now() - (socket.data.lastLocationAttempt || 0) < 1000) {
        reply({ ok: false, message: "Location updates are too frequent. Please retry." });
        return;
      }
      socket.data.lastLocationAttempt = Date.now();
      void enqueue(userId, async () => {
        if (!socket.connected) return;
        await presence.updateLocation(userId, [longitude, latitude]);
        reply({ ok: true });
      }).catch((error) => {
        logger.error("[socket] Location update failed:", error.message);
        reply({ ok: false, message: "Unable to save location. Please try again." });
      });
    });

    socket.on("disconnect", (reason) => {
      logger.info("[socket] Disconnected:", socket.id, reason);
      const userId = socket.data.userId;
      if (!userId || !socket.data.identityAttempted) return;
      void enqueue(userId, async () => {
        const remaining = io.sockets.adapter.rooms.get(`user:${userId}`);
        const remainingSocketId = remaining?.values().next().value;
        if (remainingSocketId) await presence.setOnline(userId, remainingSocketId);
        else await presence.setOffline(userId, socket.id);
      }).catch((error) => logger.error("[socket] Disconnect update failed:", error.message));
    });
  });

  return { app, server, io, drain };
}
