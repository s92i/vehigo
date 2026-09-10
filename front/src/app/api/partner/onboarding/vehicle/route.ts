import {
  onboardingErrorResponse,
  requireOnboardingUser,
} from "@/features/partner/onboarding/server/current-user";
import {
  isVehicleModelValid,
  isVehicleNumberValid,
  isVehicleType,
  normalizeVehicleNumber,
} from "@/features/partner/onboarding/validation";
import Vehicle from "@/models/vehicle.model";

type VehicleRequestBody = {
  model?: unknown;
  number?: unknown;
  type?: unknown;
};

export async function POST(req: Request) {
  try {
    const user = await requireOnboardingUser({
      allowedRoles: ["user", "partner"],
    });

    let body: VehicleRequestBody;

    try {
      body = (await req.json()) as VehicleRequestBody;
    } catch {
      return Response.json({ message: "Invalid request body" }, { status: 400 });
    }

    if (
      typeof body.type !== "string" ||
      typeof body.number !== "string" ||
      typeof body.model !== "string"
    ) {
      return Response.json(
        { message: "Vehicle type, number, and model are required" },
        { status: 400 },
      );
    }

    if (!isVehicleType(body.type)) {
      return Response.json(
        { message: "Choose a valid vehicle type" },
        { status: 400 },
      );
    }

    if (!isVehicleNumberValid(body.number)) {
      return Response.json(
        { message: "Enter a valid Indian vehicle registration number" },
        { status: 400 },
      );
    }

    if (!isVehicleModelValid(body.model)) {
      return Response.json(
        { message: "Vehicle model must be 2 to 80 characters" },
        { status: 400 },
      );
    }

    const vehicleNumber = normalizeVehicleNumber(body.number);
    const vehicleModel = body.model.trim();
    const duplicate = await Vehicle.exists({
      number: vehicleNumber,
      owner: { $ne: user._id },
    });

    if (duplicate) {
      return Response.json(
        { message: "This vehicle is already registered" },
        { status: 409 },
      );
    }

    const existingVehicle = await Vehicle.findOne({ owner: user._id });
    const detailsChanged =
      !existingVehicle ||
      existingVehicle.type !== body.type ||
      existingVehicle.number !== vehicleNumber ||
      existingVehicle.model !== vehicleModel;

    if (existingVehicle) {
      existingVehicle.type = body.type;
      existingVehicle.number = vehicleNumber;
      existingVehicle.model = vehicleModel;

      if (detailsChanged) {
        existingVehicle.status = "pending";
        existingVehicle.rejectionReason = undefined;
        existingVehicle.isActive = false;
        existingVehicle.reviewSubmittedAt = undefined;
        existingVehicle.reviewedAt = undefined;
      }

      await existingVehicle.save();
    } else {
      await Vehicle.create({
        owner: user._id,
        type: body.type,
        number: vehicleNumber,
        model: vehicleModel,
      });
    }

    user.role = "partner";

    if (detailsChanged && user.partnerOnboardingSteps > 1) {
      user.partnerOnboardingSteps = 1;
      user.partnerStatus = "pending";
      user.rejectionReason = undefined;
      user.videoKycStatus = "not_required";
      user.videoKycRoomId = undefined;
      user.videoKycRejectionReason = undefined;
    } else if (user.partnerOnboardingSteps < 1) {
      user.partnerOnboardingSteps = 1;
    }

    await user.save();

    return Response.json(
      {
        role: "partner" as const,
        partnerOnboardingSteps: user.partnerOnboardingSteps,
      },
      { status: existingVehicle ? 200 : 201 },
    );
  } catch (error) {
    return onboardingErrorResponse(error, "Unable to save vehicle details");
  }
}

export async function GET() {
  try {
    const user = await requireOnboardingUser({
      allowedRoles: ["user", "partner"],
    });
    const vehicle = await Vehicle.findOne({ owner: user._id })
      .select("type number model imageUrl status rejectionReason")
      .lean();

    return Response.json(vehicle, { status: 200 });
  } catch (error) {
    return onboardingErrorResponse(error, "Unable to load vehicle details");
  }
}
