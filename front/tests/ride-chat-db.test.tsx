// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import mongoose from "mongoose";
import { expect, it, vi } from "vitest";
import User, { type IUser } from "@/models/user.model";
import Ride, { type IRide } from "@/models/ride.model";
import { GET, POST } from "@/app/api/rides/[id]/chat/route";
import { POST as suggest } from "@/app/api/rides/[id]/chat/suggestions/route";
import { presentRide } from "@/features/rides/server";

const state = vi.hoisted(() => ({ user: null as unknown as typeof User, ride: null as unknown as typeof Ride }));
const identity = new AsyncLocalStorage<string | null>();
vi.mock("@/auth", () => ({ auth: async () => identity.getStore() ? { user: { email: identity.getStore() } } : null }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: new Proxy({}, { get: (_target, key) => {
  const value = Reflect.get(state.user, key); return typeof value === "function" ? value.bind(state.user) : value;
} }) }));
vi.mock("@/models/ride.model", () => ({ default: new Proxy({}, { get: (_target, key) => {
  const value = Reflect.get(state.ride, key); return typeof value === "function" ? value.bind(state.ride) : value;
} }) }));
const as = <T,>(email: string | null, action: () => Promise<T>) => identity.run(email, action);
const body = (data?: unknown) => new Request("http://localhost/api/chat", data === undefined ? {} : { method: "POST", body: JSON.stringify(data) });

it.skipIf(process.env.RUN_CHAT_DB_TESTS !== "1")("protects participants, persists delivery, deduplicates retries, throttles Gemini and closes ended trips", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  const database = `codex_chat_check_${randomUUID().replaceAll("-", "")}`;
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { dbName: database, serverSelectionTimeoutMS: 5000 }).asPromise();
  try {
    const originalUser = (await vi.importActual<typeof import("@/models/user.model")>("@/models/user.model")).default;
    const originalRide = (await vi.importActual<typeof import("@/models/ride.model")>("@/models/ride.model")).default;
    state.user = connection.model<IUser>("User", originalUser.schema);
    state.ride = connection.model<IRide>("Ride", originalRide.schema);
    await Promise.all([User.init(), Ride.init()]);
    const [rider, partner] = await User.create([
      { name: "Chat rider", email: "rider@chat.test", role: "user" },
      { name: "Chat partner", email: "partner@chat.test", role: "partner" },
      { name: "Other rider", email: "other@chat.test", role: "user" },
      { name: "Other partner", email: "other-partner@chat.test", role: "partner" },
      { name: "Admin", email: "admin@chat.test", role: "admin" },
    ]);
    const ride = await Ride.create({ rider: rider._id, partner: partner._id, requestKey: randomUUID(), vehicleType: "car", status: "accepted", contact: "private-phone",
      pickup: { type: "Point", coordinates: [6.6, 36.3] }, pickupLabel: "Central station", drop: { type: "Point", coordinates: [6.7, 36.4] }, dropLabel: "Park", distanceKm: 5, expiresAt: new Date() });
    const context = { params: Promise.resolve({ id: String(ride._id) }) };
    const read = (email: string | null) => as(email, () => GET(body(), context));
    const send = (email: string, text: unknown, id: string = randomUUID()) => as(email, () => POST(body({ text, id, role: "partner" }), context));
    const fetcher = vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ suggestions: ["Hello there.", "Which entrance are you near?", "Could you share a landmark?"] }) }] } }] }));
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key"); vi.stubGlobal("fetch", fetcher);

    expect((await read(null)).status).toBe(401);
    expect((await read("other@chat.test")).status).toBe(404);
    expect((await read("other-partner@chat.test")).status).toBe(404);
    expect((await read("admin@chat.test")).status).toBe(403);
    expect((await send("other@chat.test", "Hello")).status).toBe(404);
    expect((await send(rider.email, " ")).status).toBe(400);
    expect((await send(rider.email, "x".repeat(1001))).status).toBe(400);
    expect((await send(rider.email, "Hello", "invalid")).status).toBe(400);
    const id = randomUUID();
    const results = await Promise.all([send(rider.email, "Hello", id), send(rider.email, "Hello", id)]);
    expect(results.map(result => result.status).sort()).toEqual([200, 201]);
    const saved = await (await read(partner.email)).json();
    expect(saved.messages).toHaveLength(1);
    expect(saved.messages[0]).toMatchObject({ id, text: "Hello", role: "user" });
    expect(saved).not.toHaveProperty("contact");
    expect((await send(rider.email, "Spam")).status).toBe(429);
    expect((await send(partner.email, "Which entrance are you near?")).status).toBe(201);
    expect((await (await read(rider.email)).json()).messages).toHaveLength(2);
    expect(presentRide((await Ride.findById(ride._id).lean())!)).not.toHaveProperty("chatMessages");

    expect((await as("other@chat.test", () => suggest(body({}), context))).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    const generated = await Promise.all([as(partner.email, () => suggest(body({}), context)), as(partner.email, () => suggest(body({}), context))]);
    expect(generated.map(result => result.status).sort()).toEqual([200, 429]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await as(rider.email, () => suggest(body({}), context))).status).toBe(200);

    await Ride.updateOne({ _id: ride._id }, { $set: { chatMessages: Array.from({ length: 100 }, (_, index) => ({ id: randomUUID(), role: "user", text: `Message ${index}`, createdAt: new Date() })), chatUserSentAt: new Date(0) } });
    expect((await send(rider.email, "Latest message")).status).toBe(201);
    const retained = (await (await read(rider.email)).json()).messages;
    expect(retained).toHaveLength(100); expect(retained[0].text).toBe("Message 1"); expect(retained.at(-1).text).toBe("Latest message");
    for (const status of ["completed", "cancelled"]) {
      await Ride.updateOne({ _id: ride._id }, { $set: { status } });
      expect((await (await read(rider.email)).json()).active).toBe(false);
      expect((await send(rider.email, "Too late")).status).toBe(409);
      expect((await as(partner.email, () => suggest(body({}), context))).status).toBe(409);
    }
  } finally {
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
    expect(connection.name).toBe(database);
    expect(database.startsWith("codex_chat_check_")).toBe(true);
    await connection.dropDatabase(); await connection.close();
  }
}, 60000);
