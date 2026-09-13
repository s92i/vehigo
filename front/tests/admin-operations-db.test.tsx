// @vitest-environment node
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import mongoose from "mongoose";
import { expect, it, vi } from "vitest";
import type User from "@/models/user.model";
import type Ride from "@/models/ride.model";
import type Vehicle from "@/models/vehicle.model";
import type { IUser } from "@/models/user.model";
import type { IRide } from "@/models/ride.model";
import type { IVehicle } from "@/models/vehicle.model";
import { activityList, overview, readFilters, rideDetail, rideList } from "@/features/admin/operations/server";

const models = vi.hoisted(() => ({ user: null as unknown as typeof User, ride: null as unknown as typeof Ride, vehicle: null as unknown as typeof Vehicle }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: new Proxy({}, { get: (_, key) => { const value = Reflect.get(models.user, key); return typeof value === "function" ? value.bind(models.user) : value; } }) }));
vi.mock("@/models/ride.model", () => ({ default: new Proxy({}, { get: (_, key) => { const value = Reflect.get(models.ride, key); return typeof value === "function" ? value.bind(models.ride) : value; } }) }));
vi.mock("@/models/vehicle.model", () => ({ default: new Proxy({}, { get: (_, key) => { const value = Reflect.get(models.vehicle, key); return typeof value === "function" ? value.bind(models.vehicle) : value; } }) }));

// Only this uniquely named disposable database is written or dropped.
it.skipIf(process.env.RUN_ADMIN_DB_TESTS !== "1")("aggregates real MongoDB rides, payments and review history without losing older milestones", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  const database = `codex_admin_check_${randomUUID().replaceAll("-", "")}`;
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { dbName: database, serverSelectionTimeoutMS: 8000, autoIndex: false }).asPromise();
  try {
    const userModel = (await vi.importActual<typeof import("@/models/user.model")>("@/models/user.model")).default;
    const rideModel = (await vi.importActual<typeof import("@/models/ride.model")>("@/models/ride.model")).default;
    const vehicleModel = (await vi.importActual<typeof import("@/models/vehicle.model")>("@/models/vehicle.model")).default;
    models.user = connection.model<IUser>("User", userModel.schema);
    models.ride = connection.model<IRide>("Ride", rideModel.schema);
    models.vehicle = connection.model<IVehicle>("Vehicle", vehicleModel.schema);
    const now = new Date("2026-09-13T12:00:00Z");
    const today = new Date("2026-09-13T10:00:00Z");
    const old = new Date("2026-07-01T10:00:00Z");
    const rider = new mongoose.Types.ObjectId(), partner = new mongoose.Types.ObjectId();
    await models.user.collection.insertMany([
      { _id: rider, role: "user", name: "Test Rider", email: "rider@admin.test", password: "secret", createdAt: old },
      { _id: partner, role: "partner", name: "Test Partner", email: "partner@admin.test", partnerStatus: "approved", videoKycStatus: "approved", acceptingTrips: true, availableUntil: new Date("2026-09-13T12:01:00Z"), locationMode: "manual", createdAt: old, reviewActivity: [{ kind: "partner", outcome: "rejected", at: new Date("2026-09-12T10:00:00Z"), actor: "admin@admin.test", reason: "Update documents" }, { kind: "partner", outcome: "approved", at: today, actor: "admin@admin.test" }] },
    ]);
    await models.vehicle.collection.insertOne({ owner: partner, type: "car", model: "Test Car", number: "ADMINTEST", status: "approved", isActive: true, pricingCurrency: "USD", baseFare: 20, pricePerKm: 2, waitingCharge: 1, reviewedAt: today });
    const base = { rider, partner, vehicleType: "car", pickupLabel: "City centre", dropLabel: "Airport", distanceKm: 12, estimatedFare: 45, createdAt: today, expiresAt: new Date("2026-09-13T10:10:00Z"), requestKey: "secret", contact: "private-contact", stripeSessionId: "private-session" };
    const paidId = new mongoose.Types.ObjectId();
    await models.ride.collection.insertMany([
      { ...base, _id: paidId, status: "completed", completedAt: today, paidAt: today, paymentMethod: "card", paymentStatus: "paid", paymentAmount: 45 },
      { ...base, status: "pending" },
      { ...base, status: "accepted", createdAt: old, acceptedAt: today },
      { ...base, status: "completed", completedAt: today, paymentMethod: "cash", paymentAmount: 45 },
      { ...base, status: "cancelled", cancelledAt: today, paidAt: today, paymentMethod: "card", paymentStatus: "refunded", paymentAmount: 45 },
      { ...base, status: "cancelled", cancelledAt: today, paymentStatus: "refund_pending", paymentMethod: "card", paymentAmount: 45 },
    ]);
    const filters = readFilters(new URLSearchParams("range=7"), now);
    const summary = await overview(filters);
    expect(summary).toMatchObject({ total: 5, completed: 2, expired: 1, cancelled: 2, active: 1, inProgress: 1, waiting: 0, collectedOnline: 45, pendingRefunds: 1, totalRiders: 1, totalPartners: 1, availablePartners: 1 });
    expect(summary.trend).toHaveLength(7);
    expect(summary.trend.at(-1)).toEqual({ day: "2026-09-13", requested: 5, completed: 2 });
    const expired = await rideList({ ...filters, status: "expired" });
    expect(expired.total).toBe(1); expect(expired.rides[0].status).toBe("expired");
    const searched = await rideList({ ...filters, q: "Test Rider" });
    expect(searched.total).toBe(5);
    expect((await rideList({ ...filters, q: ".*" })).total).toBe(0);
    const detail = await rideDetail(String(paidId), now);
    expect(detail.riderEmail).toBe("rider@admin.test");
    for (const secret of ["password", "contact", "requestKey", "stripeSessionId"]) expect(detail).not.toHaveProperty(secret);
    const events = await activityList({ ...filters, kind: "all" });
    expect(events.items.some(item => item.title === "Ride accepted")).toBe(true); // The request itself predates the period.
    const reviews = await activityList({ ...filters, kind: "reviews" });
    expect(reviews.items.map(item => item.title)).toEqual(expect.arrayContaining(["Partner application approved", "Partner application rejected", "Vehicle approved"]));
    expect(reviews.items.find(item => item.title === "Partner application rejected")?.reason).toBe("Update documents");
    expect(reviews.items.every(item => item.kind === "reviews")).toBe(true);
    expect((await models.ride.collection.findOne({ status: "pending" }))?.status).toBe("pending"); // Reads must not mutate expired requests.
    await models.user.collection.updateOne({ _id: partner }, { $set: { partnerOnboardingSteps: 6 } });
    const pendingVehicle = { owner: partner, status: "pending", pricingConfiguredAt: today, baseFare: 20, pricePerKm: 2, waitingCharge: 1 };
    await models.vehicle.collection.insertMany([
      { ...pendingVehicle }, { ...pendingVehicle },
      { ...pendingVehicle, owner: rider, reviewSubmittedAt: today },
    ]);
    // The attention count matches reviewable partner queues, including legacy submissions,
    // excludes ineligible owners and counts a partner with multiple vehicles only once.
    expect((await overview(filters)).pendingReviews).toBe(1);
  } finally {
    if (connection.name === database && database.startsWith("codex_admin_check_")) await connection.dropDatabase();
    await connection.close();
  }
}, 60000);
