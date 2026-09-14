// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import mongoose from "mongoose";
import { expect, it, vi } from "vitest";
import User, { type IUser } from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import Ride, { type IRide } from "@/models/ride.model";
import { POST as requestRide, GET as riderFeed } from "@/app/api/rides/route";
import { GET as partnerFeed } from "@/app/api/partner/rides/route";
import { PATCH as availability } from "@/app/api/partner/availability/route";
import { PATCH as changeRide } from "@/app/api/rides/[id]/route";
import { GET as savedRide } from "@/app/api/rides/[id]/route";
import { PATCH as trackLocation } from "@/app/api/rides/[id]/location/route";
import { GET as arrivalEstimate } from "@/app/api/rides/[id]/arrival/route";
import { GET as partnerHistory } from "@/app/api/partner/rides/history/route";
import { GET as riderHistory } from "@/app/api/rides/history/route";
import { POST as nearby } from "@/app/api/vehicles/nearby/route";

const state = vi.hoisted(() => ({ user: null as unknown as typeof User, vehicle: null as unknown as typeof Vehicle, ride: null as unknown as typeof Ride }));
const identity = new AsyncLocalStorage<string | null>();
vi.mock("@/auth", () => ({ auth: async () => identity.getStore() ? { user: { email: identity.getStore() } } : null }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: new Proxy({}, { get: (_target, key) => {
  const value = Reflect.get(state.user, key); return typeof value === "function" ? value.bind(state.user) : value;
} }) }));
vi.mock("@/models/vehicle.model", () => ({ default: new Proxy({}, { get: (_target, key) => {
  const value = Reflect.get(state.vehicle, key); return typeof value === "function" ? value.bind(state.vehicle) : value;
} }) }));
vi.mock("@/models/ride.model", () => ({ default: new Proxy({}, { get: (_target, key) => {
  const value = Reflect.get(state.ride, key); return typeof value === "function" ? value.bind(state.ride) : value;
} }) }));

const body = (data: unknown) => new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify(data) });
const as = <T,>(email: string | null, action: () => Promise<T>) => identity.run(email, action);
const rider = "rider@ride-check.test";
const partner = "partner@ride-check.test";
const partner2 = "partner2@ride-check.test";
const draft = { vehicle: "bike", mobile: "+213555123456", pickup: { text: "Constantine", position: [36.3, 6.6] }, drop: { text: "Annaba", position: [36.9, 7.7] } };
const create = (email = rider) => as(email, () => requestRide(body({ ...draft, requestKey: randomUUID() })));
const action = (email: string, id: string, action: string, pin?: string) => as(email, () => changeRide(body({ action, pin }), { params: Promise.resolve({ id }) }));
const online = (email = partner, position = [36.3, 6.61]) => as(email, () => availability(body({ action: "online", mode: "manual", label: "Constantine centre", position })));

// Uses the configured MongoDB server, but a unique disposable database only.
it.skipIf(process.env.RUN_RIDES_DB_TESTS !== "1")("persists requests, matches area and type, protects privacy, and arbitrates concurrent acceptance", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  const database = `codex_rides_check_${randomUUID().replaceAll("-", "")}`;
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { dbName: database, serverSelectionTimeoutMS: 5000 }).asPromise();
  try {
    const originalUser = (await vi.importActual<typeof import("@/models/user.model")>("@/models/user.model")).default;
    const originalVehicle = (await vi.importActual<typeof import("@/models/vehicle.model")>("@/models/vehicle.model")).default;
    const originalRide = (await vi.importActual<typeof import("@/models/ride.model")>("@/models/ride.model")).default;
    state.user = connection.model<IUser>("User", originalUser.schema);
    state.vehicle = connection.model("Vehicle", originalVehicle.schema);
    state.ride = connection.model<IRide>("Ride", originalRide.schema);
    await Promise.all([User.init(), Vehicle.init(), Ride.init()]);
    await User.create({ name: "Test rider", email: rider, role: "user" });
    await User.create({ name: "Other rider", email: "other@ride-check.test", role: "user" });
    for (const email of [partner, partner2]) {
      const user = await User.create({ name: "Test partner", email, role: "partner", partnerStatus: "approved", videoKycStatus: "approved" });
      await Vehicle.create({ owner: user._id, type: "bike", model: "Test bike", number: email, status: "approved", isActive: true, pricingCurrency: "USD", baseFare: 20, pricePerKm: 2, waitingCharge: 1 });
    }
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: "Ok", routes: [{ distance: 144200, duration: 6900, geometry: { coordinates: [[6.6, 36.3], [7.7, 36.9]] } }] }) }));
    expect((await as(null, () => riderFeed())).status).toBe(401);
    expect((await as(rider, () => partnerFeed())).status).toBe(403);
    expect((await as(partner, () => requestRide(body({ ...draft, requestKey: randomUUID() })))).status).toBe(403);
    expect((await as(rider, () => requestRide(body({ ...draft, pickup: { text: "bad", position: [91, 0] }, requestKey: randomUUID() })))).status).toBe(400);

    const response = await create();
    expect(response.status).toBe(201);
    const saved = (await response.json()).ride;
    expect(saved.distanceKm).toBe(144.2);
    expect((await (await create()).json()).ride.id).toBe(saved.id);
    expect(await Ride.countDocuments()).toBe(1);
    expect((await (await as(partner, partnerFeed)).json()).rides).toEqual([]);
    // Reproduce a fully approved account whose USD dashboard still has the
    // old currency marker in storage. No prices or review data may change.
    const legacyOwner = (await User.findOne({ email: partner }))!._id;
    await Vehicle.collection.updateOne({ owner: legacyOwner }, { $set: { pricingCurrency: "INR", pricingConfiguredAt: new Date("2026-08-19"), reviewedAt: new Date("2026-08-20") } });
    const beforeUpgrade = await Vehicle.findOne({ owner: legacyOwner }).lean();
    expect((await (await as(partner, partnerFeed)).json()).availability.reason).toContain("legacy currency marker");
    expect((await online()).status).toBe(200);
    expect(await Vehicle.findOne({ owner: legacyOwner }).lean()).toEqual({ ...beforeUpgrade, pricingCurrency: "USD" });
    // Retrying is idempotent and must not rewrite review or pricing timestamps.
    expect((await online()).status).toBe(200);
    expect(await Vehicle.findOne({ owner: legacyOwner }).lean()).toEqual({ ...beforeUpgrade, pricingCurrency: "USD" });
    const otherOwner = (await User.findOne({ email: partner2 }))!._id;
    await Vehicle.collection.updateOne({ owner: otherOwner }, { $set: { pricingCurrency: "EUR" } });
    const unsupported = await online(partner2);
    expect(unsupported.status).toBe(409);
    expect((await unsupported.json()).message).toContain("currency is unsupported");
    expect((await Vehicle.findOne({ owner: otherOwner }).lean()).pricingCurrency).toBe("EUR");
    await Vehicle.collection.updateOne({ owner: otherOwner }, { $set: { pricingCurrency: "INR", status: "pending", pricingConfiguredAt: new Date() } });
    const unapproved = await online(partner2);
    expect(unapproved.status).toBe(409);
    expect((await unapproved.json()).message).toContain("awaiting approval");
    expect((await Vehicle.findOne({ owner: otherOwner }).lean()).pricingCurrency).toBe("INR");
    await Vehicle.collection.updateOne({ owner: otherOwner }, { $set: { pricingCurrency: "USD", status: "approved" } });
    const feed = await (await as(partner, partnerFeed)).json();
    expect(feed.rides.map((r: { id: string }) => r.id)).toEqual([saved.id]);
    expect(feed.rides[0].pickupDistanceKm).toBeGreaterThan(0.8);
    expect(feed.rides[0]).not.toHaveProperty("contact");
    expect(feed.rides[0]).not.toHaveProperty("rider");
    expect(feed.rides[0].estimatedFare).toBe(308.4);
    const search = () => as(rider, () => nearby(body({ latitude: 36.3, longitude: 6.6, vehicleType: "bike" })));
    expect((await (await search()).json()).vehicles).toHaveLength(1);

    await online(partner, [36.9, 7.7]);
    expect((await (await as(partner, partnerFeed)).json()).rides).toEqual([]);
    expect((await action(partner, saved.id, "accept")).status).toBe(409);
    await online();
    const driver = await User.findOne({ email: partner });
    await Vehicle.updateOne({ owner: driver!._id }, { $set: { type: "car" } });
    expect((await (await as(partner, partnerFeed)).json()).rides).toEqual([]);
    expect((await action(partner, saved.id, "accept")).status).toBe(409);
    await Vehicle.updateOne({ owner: driver!._id }, { $set: { type: "bike" } });
    await User.updateOne({ email: partner }, { $set: { locationMode: "live", locationUpdatedAt: new Date(0) } });
    expect((await (await as(partner, partnerFeed)).json()).availability.online).toBe(false);
    expect((await (await search()).json()).vehicles).toHaveLength(0);
    await online();
    await as(partner, () => availability(body({ action: "offline" })));
    await as(partner, () => availability(body({ action: "heartbeat" })));
    expect((await (await as(partner, partnerFeed)).json()).availability.online).toBe(false);
    await online();
    await as(partner, () => availability(body({ action: "location", mode: "live", label: "Late GPS", position: [0, 0] })));
    expect((await User.findOne({ email: partner }))!.location!.coordinates).toEqual([6.61, 36.3]);
    await online(partner2);

    const accepted = await Promise.all([action(partner, saved.id, "accept"), action(partner2, saved.id, "accept")]);
    expect(accepted.map(r => r.status).sort()).toEqual([200, 409]);
    const winner = accepted[0].status === 200 ? partner : partner2;
    const loser = winner === partner ? partner2 : partner;
    expect((await (await as(winner, partnerFeed)).json()).active.contact).toBe(draft.mobile);
    expect((await (await as(loser, partnerFeed)).json()).active).toBeNull();
    expect((await (await search()).json()).vehicles).toHaveLength(1);
    const second = (await (await create("other@ride-check.test")).json()).ride;
    expect((await action(winner, second.id, "accept")).status).toBe(409);
    expect((await action("other@ride-check.test", saved.id, "cancel")).status).toBe(409);
    expect((await action(loser, saved.id, "complete")).status).toBe(409);
    expect((await action(winner, saved.id, "complete")).status).toBe(409);
    expect((await action(winner, saved.id, "arrive")).status).toBe(409);
    const readSaved = () => as(rider, () => savedRide(body({}), { params: Promise.resolve({ id: saved.id }) }));
    const privateRide = (await (await readSaved()).json()).ride;
    const pin = privateRide.pickupPin;
    expect(pin).toMatch(/^\d{6}$/);
    expect((await (await as(winner, partnerFeed)).json()).active).not.toHaveProperty("pickupPin");
    expect((await action(loser, saved.id, "on_way")).status).toBe(409);
    expect((await action(winner, saved.id, "on_way")).status).toBe(200);
    await as(winner, () => trackLocation(body({ position: [36.31, 6.61], accuracy: 12, capturedAt: Date.now(), sentAt: Date.now() }), { params: Promise.resolve({ id: saved.id }) }));
    const arrival = (email = rider) => as(email, () => arrivalEstimate(body({}), { params: Promise.resolve({ id: saved.id }) }));
    expect((await arrival(winner)).status).toBe(403);
    expect((await arrival("other@ride-check.test")).status).toBe(404);
    const fetchCount = vi.mocked(fetch).mock.calls.length;
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ code: "Ok", routes: [{ distance: 1800, duration: 240, geometry: { coordinates: [[6.61, 36.31], [6.6, 36.3]] } }] }) } as Response);
    const arrivals = await Promise.all([arrival(), arrival(), arrival()]);
    const estimates = await Promise.all(arrivals.map(response => response.json()));
    expect(estimates.some(estimate => estimate.status === "ready")).toBe(true);
    expect(vi.mocked(fetch).mock.calls.length - fetchCount).toBe(1);
    const cachedArrival = await (await arrival()).json();
    expect(cachedArrival.route.durationMinutes).toBe(4);
    expect((await Ride.findById(saved.id).lean())!.pickupArrival!.distanceKm).toBe(1.8);
    expect((await (await readSaved()).json()).ride).not.toHaveProperty("pickupArrival");
    expect((await action(winner, saved.id, "start", pin)).status).toBe(409);
    expect((await action(winner, saved.id, "arrive")).status).toBe(200);
    expect(await Ride.findById(saved.id).lean()).not.toHaveProperty("pickupArrival");
    expect((await (await arrival()).json()).reason).toBe("arrived");
    const wrongPin = pin === "000000" ? "111111" : "000000";
    const guesses = await Promise.all(Array.from({ length: 8 }, () => action(winner, saved.id, "start", wrongPin)));
    expect(guesses.filter(result => result.status === 400)).toHaveLength(5);
    expect(guesses.filter(result => result.status === 409)).toHaveLength(3);
    expect((await action(winner, saved.id, "start", pin)).status).toBe(409);
    await Ride.updateOne({ _id: saved.id }, { $set: { pickupPinAttemptedAt: new Date(Date.now() - 301000) } });
    const starts = await Promise.all([action(winner, saved.id, "start", pin), action(winner, saved.id, "start", pin)]);
    expect(starts.map(result => result.status).sort()).toEqual([200, 409]);
    expect((await action(rider, saved.id, "cancel")).status).toBe(409);
    expect((await action(winner, saved.id, "release")).status).toBe(409);
    expect((await action(winner, saved.id, "arrive")).status).toBe(409);
    const capturedAt = Date.now();
    const tracking = (email: string, at = capturedAt) => as(email, () => trackLocation(body({ position: [36.31, 6.61], accuracy: 12, capturedAt: at }), { params: Promise.resolve({ id: saved.id }) }));
    expect((await tracking(loser)).status).toBe(409);
    expect((await tracking(rider)).status).toBe(403);
    expect((await tracking(winner)).status).toBe(200);
    expect((await tracking(winner, capturedAt - 1)).status).toBe(409);
    const moving = (await (await readSaved()).json()).ride;
    expect(moving.driverLocation.position).toEqual([36.31, 6.61]);
    expect(moving).not.toHaveProperty("pickupPin");
    expect(moving).not.toHaveProperty("pickupPinAttempts");
    expect(moving.startedAt).toBeTruthy();
    for (const offset of [-3600000, 3600000]) {
      const clientNow = Date.now() + offset;
      const response = await as(winner, () => trackLocation(body({ position: [36.31, 6.61], accuracy: 25000, capturedAt: clientNow, sentAt: clientNow }), { params: Promise.resolve({ id: saved.id }) }));
      expect(response.status).toBe(200);
      const stored = await Ride.findById(saved.id).lean();
      expect(stored!.driverLocation!.accuracy).toBe(25000);
      expect(Math.abs(Date.now() - stored!.driverLocation!.updatedAt.getTime())).toBeLessThan(5000);
    }
    expect((await action(winner, second.id, "accept")).status).toBe(409);
    expect((await action(winner, saved.id, "complete")).status).toBe(200);
    expect((await tracking(winner, capturedAt + 1)).status).toBe(409);
    expect((await (await readSaved()).json()).ride).not.toHaveProperty("driverLocation");
    expect(await Ride.findById(saved.id).lean()).not.toHaveProperty("driverLocation");
    const historyRequest = () => new Request("http://localhost/api/partner/rides/history?status=completed");
    const history = await (await as(winner, () => partnerHistory(historyRequest()))).json();
    expect(history.rides.map((r: { id: string }) => r.id)).toEqual([saved.id]);
    expect(history.rides[0].completedAt).toBeTruthy();
    expect(history.rides[0].estimatedFare).toBe(308.4);
    expect(history.rides[0]).not.toHaveProperty("contact");
    expect((await (await as(loser, () => partnerHistory(historyRequest()))).json()).rides).toEqual([]);
    expect((await (await as(rider, () => riderHistory(historyRequest()))).json()).rides[0].id).toBe(saved.id);
    const restored = await as(rider, () => savedRide(historyRequest(), { params: Promise.resolve({ id: saved.id }) }));
    expect((await restored.json()).ride.status).toBe("completed");
    expect((await as("other@ride-check.test", () => savedRide(historyRequest(), { params: Promise.resolve({ id: saved.id }) }))).status).toBe(404);
    expect((await action(winner, second.id, "accept")).status).toBe(200);
    // Existing accepted bookings without journey fields also use the PIN flow.
    await Ride.updateOne({ _id: second.id }, { $unset: { journeyStage: 1, pickupPinAttempts: 1 } });
    const secondView = (await (await as("other@ride-check.test", () => savedRide(body({}), { params: Promise.resolve({ id: second.id }) }))).json()).ride;
    expect(secondView.journeyStage).toBe("accepted");
    expect((await action(winner, second.id, "on_way")).status).toBe(200);
    expect((await action(winner, second.id, "arrive")).status).toBe(200);
    const startOrCancel = await Promise.all([action(winner, second.id, "start", secondView.pickupPin), action("other@ride-check.test", second.id, "cancel")]);
    expect(startOrCancel.map(result => result.status).sort()).toEqual([200, 409]);
    const afterRace = await Ride.findById(second.id).lean();
    if (afterRace!.status === "accepted") {
      expect(afterRace!.journeyStage).toBe("in_progress");
      expect((await action(winner, second.id, "complete")).status).toBe(200);
    } else expect(afterRace!.status).toBe("cancelled");
    expect((await (await as(winner, partnerFeed)).json()).active).toBeNull();

    const expired = (await (await create()).json()).ride;
    await Ride.updateOne({ _id: expired.id }, { $set: { expiresAt: new Date(0) } });
    expect((await action(partner, expired.id, "accept")).status).toBe(409);
    expect((await (await as(rider, riderFeed)).json()).rides[0].status).toBe("expired");
    const replacement = await create();
    expect(replacement.status).toBe(201);
    expect((await replacement.json()).ride.id).not.toBe(expired.id);
  } finally {
    vi.unstubAllGlobals();
    expect(connection.name).toBe(database);
    expect(database.startsWith("codex_rides_check_")).toBe(true);
    await connection.dropDatabase();
    await connection.close();
  }
}, 60000);
