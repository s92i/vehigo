// @vitest-environment node
import mongoose, { Schema } from "mongoose";
import { expect, it, vi } from "vitest";

it("replaces a cached pre-journey model instead of silently stripping stage and GPS writes", async () => {
  const original = mongoose.models.Ride;
  if (original) mongoose.deleteModel("Ride");
  const old = mongoose.model("Ride", new Schema({ status: String, updatedAt: Date }));
  try {
    vi.resetModules();
    const Ride = (await import("@/models/ride.model")).default;
    expect(Ride).not.toBe(old);
    expect(Ride.schema.path("journeyStage")).toBeDefined();
    expect(Ride.schema.path("driverLocation")).toBeDefined();
    const trip = new Ride({ journeyStage: "on_way", driverLocation: { position: [36.3, 6.6], accuracy: 25000, updatedAt: new Date() } });
    expect(trip.toObject().journeyStage).toBe("on_way");
    expect(trip.toObject().driverLocation?.accuracy).toBe(25000);
    await expect(trip.validate(["journeyStage", "driverLocation"])).resolves.toBeUndefined();
    vi.resetModules();
    expect((await import("@/models/ride.model")).default).toBe(Ride);
  } finally {
    mongoose.deleteModel("Ride");
    if (original) mongoose.models.Ride = original;
  }
});
