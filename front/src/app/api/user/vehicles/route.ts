import { auth } from "@/auth";
import { isVehicleType } from "@/features/partner/onboarding/validation";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ message: "Please sign in to view vehicles." }, { status: 401 });
  const type = new URL(request.url).searchParams.get("type") ?? "";
  if (!isVehicleType(type)) return Response.json({ message: "Choose a valid vehicle type." }, { status: 400 });

  try {
    await connectDb();
    // These are approved listings, not a claim of nearby drivers or live availability.
    const owners = await User.find({ role: "partner", partnerStatus: "approved", videoKycStatus: "approved" }).select("_id").lean();
    const vehicles = await Vehicle.find({
      type,
      status: "approved",
      isActive: true,
      owner: { $in: owners.map(owner => owner._id) },
      pricingCurrency: "USD",
      baseFare: { $gte: 20, $lte: 5000 },
      pricePerKm: { $gte: 1, $lte: 500 },
      waitingCharge: { $gte: 0, $lte: 100 },
    }).select("_id model type number imageUrl baseFare pricePerKm waitingCharge pricingCurrency").sort({ baseFare: 1, _id: 1 }).limit(50).lean();

    return Response.json({ vehicles: vehicles.map(vehicle => ({
      id: String(vehicle._id), model: vehicle.model, type: vehicle.type,
      number: vehicle.number, imageUrl: vehicle.imageUrl,
      baseFare: vehicle.baseFare, pricePerKm: vehicle.pricePerKm,
      waitingCharge: vehicle.waitingCharge, currency: vehicle.pricingCurrency,
    })) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ message: "We couldn’t load vehicles. Please try again." }, { status: 503 });
  }
}
