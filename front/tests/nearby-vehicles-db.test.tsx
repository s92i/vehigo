// @vitest-environment node
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import mongoose, { type PipelineStage } from "mongoose";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/vehicles/nearby/route";
import { NEARBY_VEHICLE_LIMIT, type NearbyVehicle } from "@/features/user/nearby-vehicles";

const mocks = vi.hoisted(() => ({ aggregate: vi.fn(), collectionName: "" }));
vi.mock("@/auth", () => ({ auth: async () => ({ user: { email: "nearby-test@example.com" } }) }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { aggregate: mocks.aggregate } }));
vi.mock("@/models/vehicle.model", () => ({ default: { collection: { get name() { return mocks.collectionName; } } } }));

// Opt in with RUN_NEARBY_DB_TESTS=1. Only unique temporary collections are written.
it.skipIf(process.env.RUN_NEARBY_DB_TESTS !== "1")("filters and ranks nearby vehicles using MongoDB's real geospatial and owner indexes", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  expect(process.env.MONGODB_URI).toBeTruthy();
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { autoIndex: false, serverSelectionTimeoutMS: 5000 }).asPromise();
  const prefix = `codex_nearby_check_${randomUUID().replaceAll("-", "")}`;
  const users = connection.collection(`${prefix}_users`);
  const vehicles = connection.collection(`${prefix}_vehicles`);
  mocks.collectionName = vehicles.name;
  try {
    await users.createIndex({ location: "2dsphere" });
    await vehicles.createIndex({ owner: 1 }, { unique: true });
    mocks.aggregate.mockImplementation((pipeline: PipelineStage[]) => ({
      option: (options: { maxTimeMS: number }) => ({ exec: () => users.aggregate(pipeline, options).toArray() }),
    }));
    const fixture = (model: string, longitude: number, driver: Record<string, unknown> = {}, vehicle: Record<string, unknown> = {}) => {
      const owner = new mongoose.Types.ObjectId();
      return {
        driver: { _id: owner, role: "partner", isOnline: true, acceptingTrips: true, availableUntil: new Date(Date.now() + 60000), locationMode: "manual", partnerStatus: "approved", videoKycStatus: "approved", location: { type: "Point", coordinates: [longitude, 36.3] }, email: "private@example.com", socketId: "private-socket", ...driver },
        vehicle: { _id: new mongoose.Types.ObjectId(), owner, type: "car", model, status: "approved", isActive: true, pricingCurrency: "USD", baseFare: 20, pricePerKm: 2, waitingCharge: 0, number: "PRIVATE-PLATE", rejectionReason: "private-review", ...vehicle },
      };
    };
    const fixtures = [
      fixture("Far Car", 6.62), fixture("Near Car", 6.61), fixture("Outside Radius", 6.8),
      fixture("Offline", 6.601, { acceptingTrips: false }),
      fixture("Disconnected", 6.601, { availableUntil: new Date(0) }),
      fixture("Stale GPS", 6.601, { locationMode: "live", locationUpdatedAt: new Date(0) }),
      fixture("Unapproved Partner", 6.601, { partnerStatus: "pending" }),
      fixture("Unverified Partner", 6.601, { videoKycStatus: "rejected" }),
      fixture("Wrong Role", 6.601, { role: "user" }),
      fixture("No Location", 6.601, { location: null }),
      fixture("Inactive Vehicle", 6.601, {}, { isActive: false }),
      fixture("Unapproved Vehicle", 6.601, {}, { status: "pending" }),
      fixture("No Pricing", 6.601, {}, { baseFare: null }),
      fixture("Invalid Pricing", 6.601, {}, { pricePerKm: 0 }),
      fixture("Wrong Currency", 6.601, {}, { pricingCurrency: "EUR" }),
      ...Array.from({ length: 55 }, (_, index) => fixture(`Closer Bike ${index}`, 6.601 + index * 0.00001, {}, { type: "bike" })),
    ];
    await users.insertMany(fixtures.map(item => item.driver));
    await vehicles.insertMany(fixtures.map(item => item.vehicle));
    const search = async (vehicleType = "car", latitude = 36.3, longitude = 6.6) => {
      const response = await POST(new Request("http://localhost/api/vehicles/nearby", {
        method: "POST", body: JSON.stringify({ latitude, longitude, vehicleType }),
      }));
      expect(response.status).toBe(200);
      return (await response.json()).vehicles as NearbyVehicle[];
    };
    const nearby = await search();
    expect(nearby.map(vehicle => vehicle.model)).toEqual(["Near Car", "Far Car"]);
    expect(nearby[0].pickupDistanceKm).toBeGreaterThan(0.8);
    expect(nearby[0].pickupDistanceKm).toBeLessThan(1);
    expect(nearby[1].pickupDistanceKm).toBeGreaterThan(nearby[0].pickupDistanceKm);
    expect(nearby[0].id).toBe(String(fixtures[1].vehicle._id));
    expect(Object.keys(nearby[0]).sort()).toEqual(["id", "model", "number", "type", "baseFare", "pricePerKm", "waitingCharge", "currency", "pickupDistanceKm"].sort());
    expect(await search("truck")).toEqual([]);
    expect(await search("car", 0, 0)).toEqual([]);

    const plan = await users.aggregate(mocks.aggregate.mock.calls[0][0]).explain("executionStats");
    expect(JSON.stringify(plan)).toContain('"indexName":"location_2dsphere"');
    expect(JSON.stringify(plan)).toContain('"indexesUsed":["owner_1"]');

    const moreCars = Array.from({ length: 60 }, (_, index) => fixture(`Match ${index}`, 6.63 + index * 0.0005));
    await users.insertMany(moreCars.map(item => item.driver));
    await vehicles.insertMany(moreCars.map(item => item.vehicle));
    const capped = await search();
    expect(capped).toHaveLength(NEARBY_VEHICLE_LIMIT);
    expect(capped.map(vehicle => vehicle.model)).toEqual(["Near Car", "Far Car", ...Array.from({ length: 48 }, (_, index) => `Match ${index}`)]);
  } finally {
    try {
      // Drop only the collections created by this run; never the application database.
      for (const collection of [users, vehicles]) {
        expect(collection.name.startsWith(prefix)).toBe(true);
        await collection.drop();
      }
    } finally { await connection.close(); }
  }
}, 30000);
