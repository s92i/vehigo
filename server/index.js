import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { createSocketServer } from "./socket-server.js";
import { createUserPresenceStore } from "./user-presence.js";

dotenv.config({ path: fileURLToPath(new URL(".env", import.meta.url)) });
const port = Number(process.env.PORT || 8000);
const mongodbUrl = process.env.MONGODB_URI;

const connectDb = async () => {
  if (!mongodbUrl) {
    throw new Error("MONGODB_URI must point to the same database as the frontend.");
  }
  try {
    await mongoose.connect(mongodbUrl, { serverSelectionTimeoutMS: 5000 });
    console.info("[database] Connected");
  } catch (error) {
    throw new Error("Database connection failed.", { cause: error });
  }
};

const presence = createUserPresenceStore();
const { server, io, drain } = createSocketServer({
  frontendUrl: process.env.NEXT_BASE_URL || "http://localhost:3000",
  presence,
});

server.on("error", (error) => {
  console.error("[server] Failed to listen:", error.message);
  process.exitCode = 1;
  void mongoose.disconnect();
});

try {
  await connectDb();
  await presence.initialize();
  server.listen(port, () => {
    console.info(`[socket] Listening on http://localhost:${port}`);
  });
} catch (error) {
  console.error("[server] Startup failed:", error.message);
  process.exitCode = 1;
  await mongoose.disconnect();
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  io.close(() => {
    void drain().then(() => mongoose.disconnect()).then(() => process.exit(0));
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
