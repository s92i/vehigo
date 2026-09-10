import { AVAILABILITY_LEASE_MS, partnerReadinessIssue, validPosition } from "@/features/rides/policy";
import { normalizeLegacyVehiclePricing } from "@/features/rides/legacy-pricing";
import { currentUser, failure, json, readBody, RideError } from "@/features/rides/server";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

export async function PATCH(request: Request) {
  try {
    const user = await currentUser("partner");
    const body = await readBody(request);
    if (body.action === "offline") {
      await User.updateOne({ _id: user._id }, { $set: { acceptingTrips: false }, $unset: { availableUntil: 1 } });
      return json({ ok: true });
    }
    if (body.action === "heartbeat") {
      // A heartbeat never enables availability, including from a stale second tab.
      await User.updateOne({ _id: user._id, acceptingTrips: true }, { $set: { availableUntil: new Date(Date.now() + AVAILABILITY_LEASE_MS) } });
      return json({ ok: true });
    }
    if (body.action !== "online" && body.action !== "location") throw new RideError("Choose a valid availability action.");
    if ((body.mode !== "live" && body.mode !== "manual") || !validPosition(body.position)
      || typeof body.label !== "string" || !body.label.trim() || body.label.length > 300) throw new RideError("Choose a confirmed location.");
    if (body.action === "location") {
      // A late GPS response must not replace a manual location or re-enable an offline partner.
      await User.updateOne({ _id: user._id, acceptingTrips: true, locationMode: "live" }, {
        $set: { location: { type: "Point", coordinates: [body.position[1], body.position[0]] }, locationLabel: body.label.trim(), locationUpdatedAt: new Date() },
      }, { runValidators: true });
      return json({ ok: true });
    }
    if (user.partnerStatus === "approved" && user.videoKycStatus === "approved") {
      await normalizeLegacyVehiclePricing(user._id);
    }
    const vehicle = await Vehicle.findOne({ owner: user._id }).lean();
    const issue = partnerReadinessIssue(user, vehicle);
    if (issue) throw new RideError(issue, 409);
    await User.updateOne({ _id: user._id }, { $set: {
      acceptingTrips: true, locationMode: body.mode, locationLabel: body.label.trim(),
      location: { type: "Point", coordinates: [body.position[1], body.position[0]] },
      locationUpdatedAt: new Date(), availableUntil: new Date(Date.now() + AVAILABILITY_LEASE_MS),
    } }, { runValidators: true });
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
