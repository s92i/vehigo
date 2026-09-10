import {
  onboardingErrorResponse,
  OnboardingRequestError,
  requireOnboardingUser,
} from "@/features/partner/onboarding/server/current-user";
import {
  isBaseFareValid,
  isPricePerKmValid,
  isWaitingChargeValid,
  normalizePrice,
} from "@/features/partner/onboarding/validation";
import Vehicle from "@/models/vehicle.model";

type PricingRequestBody = {
  baseFare?: unknown;
  pricePerKm?: unknown;
  waitingCharge?: unknown;
};

const requirePricingAccess = async () => {
  const user = await requireOnboardingUser({
    allowedRoles: ["partner"],
    minimumCompletedStep: 5,
  });

  if (user.partnerStatus !== "approved" || user.videoKycStatus !== "approved") {
    throw new OnboardingRequestError(
      "Video KYC approval is required before setting pricing",
      409,
    );
  }

  return user;
};

export async function POST(req: Request) {
  try {
    const user = await requirePricingAccess();
    let body: PricingRequestBody;

    try {
      body = (await req.json()) as PricingRequestBody;
    } catch {
      return Response.json(
        { message: "Invalid request body" },
        { status: 400 },
      );
    }

    if (!isBaseFareValid(body.baseFare)) {
      return Response.json(
        { message: "Base fare must be between $20 and $5,000" },
        { status: 400 },
      );
    }

    if (!isPricePerKmValid(body.pricePerKm)) {
      return Response.json(
        { message: "Per-kilometre price must be between $1 and $500" },
        { status: 400 },
      );
    }

    if (!isWaitingChargeValid(body.waitingCharge)) {
      return Response.json(
        { message: "Waiting charge must be between $0 and $100 per minute" },
        { status: 400 },
      );
    }

    const baseFare = normalizePrice(body.baseFare as number);
    const pricePerKm = normalizePrice(body.pricePerKm as number);
    const waitingCharge = normalizePrice(body.waitingCharge as number);
    const vehicle = await Vehicle.findOne({ owner: user._id });

    if (!vehicle) {
      throw new OnboardingRequestError(
        "Add a vehicle before configuring pricing",
        409,
      );
    }

    const pricingChanged =
      vehicle.baseFare !== baseFare ||
      vehicle.pricePerKm !== pricePerKm ||
      vehicle.waitingCharge !== waitingCharge;
    const requiresVehicleReview =
      pricingChanged ||
      vehicle.status !== "approved" ||
      user.partnerOnboardingSteps < 8;

    vehicle.baseFare = baseFare;
    vehicle.pricePerKm = pricePerKm;
    vehicle.waitingCharge = waitingCharge;
    vehicle.pricingCurrency = "USD";
    vehicle.pricingConfiguredAt = new Date();

    if (requiresVehicleReview) {
      vehicle.status = "pending";
      vehicle.isActive = false;
      vehicle.rejectionReason = undefined;
      vehicle.reviewSubmittedAt = new Date();
      vehicle.reviewedAt = undefined;
    }

    await vehicle.save();

    if (requiresVehicleReview) {
      user.partnerOnboardingSteps = 6;
    }

    await user.save();

    return Response.json(
      {
        partnerOnboardingSteps: user.partnerOnboardingSteps,
        pricing: {
          baseFare,
          currency: "USD" as const,
          pricePerKm,
          waitingCharge,
        },
        vehicleReview: {
          rejectionReason: null,
          status: requiresVehicleReview
            ? ("pending" as const)
            : ("approved" as const),
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return onboardingErrorResponse(error, "Unable to save vehicle pricing");
  }
}

export async function GET() {
  try {
    const user = await requirePricingAccess();
    const vehicle = await Vehicle.findOne({ owner: user._id })
      .select(
        "type model number imageUrl baseFare pricePerKm waitingCharge pricingCurrency pricingConfiguredAt status rejectionReason isActive",
      )
      .lean();

    if (!vehicle) {
      throw new OnboardingRequestError(
        "Add a vehicle before configuring pricing",
        409,
      );
    }

    return Response.json(
      {
        isActive: vehicle.isActive === true,
        vehicle: {
          type: vehicle.type,
          model: vehicle.model,
          number: vehicle.number,
          imageUrl: vehicle.imageUrl,
        },
        pricing: {
          baseFare: vehicle.baseFare ?? null,
          currency: "USD",
          pricePerKm: vehicle.pricePerKm ?? null,
          waitingCharge: vehicle.waitingCharge ?? null,
          configuredAt: vehicle.pricingConfiguredAt ?? null,
        },
        vehicleReview: {
          status: vehicle.status,
          rejectionReason: vehicle.rejectionReason ?? null,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return onboardingErrorResponse(error, "Unable to load vehicle pricing");
  }
}
