import { auth } from "@/auth";
import { isVehicleType, PRICING_LIMITS } from "@/features/partner/onboarding/validation";
import { NEARBY_RADIUS_KM, NEARBY_VEHICLE_LIMIT, type NearbyVehicle } from "@/features/user/nearby-vehicles";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

const headers = { "Cache-Control": "private, no-store" };
const invalidRequest = (message: string) => Response.json({ message }, { status: 400, headers });

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return Response.json({ message: "Please sign in to view nearby vehicles." }, { status: 401, headers });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return invalidRequest("Provide a valid JSON request body.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return invalidRequest("Provide pickup coordinates and a vehicle type.");
    }

    const { latitude, longitude, vehicleType } = body as Record<string, unknown>;
    if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      return invalidRequest("Provide valid numeric pickup coordinates.");
    }
    if (typeof vehicleType !== "string" || !isVehicleType(vehicleType)) {
      return invalidRequest("Choose a valid vehicle type.");
    }

    await connectDb();
    // Use the location 2dsphere index and Vehicle's unique owner index in one query.
    const vehicles = await User.aggregate<NearbyVehicle>([
      {
        $geoNear: {
          key: "location",
          near: { type: "Point", coordinates: [longitude, latitude] },
          distanceField: "pickupDistanceKm",
          distanceMultiplier: 0.001,
          maxDistance: NEARBY_RADIUS_KM * 1000,
          spherical: true,
          query: { role: "partner", isOnline: true, partnerStatus: "approved", videoKycStatus: "approved" },
        },
      },
      { $project: { _id: 1, pickupDistanceKm: 1 } },
      {
        $lookup: {
          from: Vehicle.collection.name,
          localField: "_id",
          foreignField: "owner",
          pipeline: [
            {
              $match: {
                type: vehicleType,
                status: "approved",
                isActive: true,
                pricingCurrency: "USD",
                baseFare: { $gte: PRICING_LIMITS.baseFare.min, $lte: PRICING_LIMITS.baseFare.max },
                pricePerKm: { $gte: PRICING_LIMITS.pricePerKm.min, $lte: PRICING_LIMITS.pricePerKm.max },
                waitingCharge: { $gte: PRICING_LIMITS.waitingCharge.min, $lte: PRICING_LIMITS.waitingCharge.max },
              },
            },
            { $project: { _id: 1, type: 1, model: 1, baseFare: 1, pricePerKm: 1, waitingCharge: 1, pricingCurrency: 1 } },
          ],
          as: "vehicle",
        },
      },
      { $unwind: "$vehicle" },
      // Limit matching vehicles, not partners: closer partners may have another vehicle type.
      { $limit: NEARBY_VEHICLE_LIMIT },
      {
        $project: {
          _id: 0,
          id: { $toString: "$vehicle._id" },
          type: "$vehicle.type",
          model: "$vehicle.model",
          baseFare: "$vehicle.baseFare",
          pricePerKm: "$vehicle.pricePerKm",
          waitingCharge: "$vehicle.waitingCharge",
          currency: "$vehicle.pricingCurrency",
          pickupDistanceKm: 1,
        },
      },
    ]).option({ maxTimeMS: 5000 }).exec();

    return Response.json({ vehicles }, { headers });
  } catch {
    return Response.json({ message: "We couldn’t load nearby vehicles. Please try again." }, { status: 503, headers });
  }
}
