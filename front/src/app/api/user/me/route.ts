import { auth } from "@/auth";
import { getEffectiveVideoKycStatus } from "@/features/video-kyc/server/status";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user?.email) {
      return Response.json(
        {
          message: "User isn't authenticated",
        },
        {
          status: 401,
        },
      );
    }

    await connectDb();

    const user = await User.findOne({
      email: session.user.email.trim().toLowerCase(),
    })
      .select(
        "_id name email role partnerOnboardingSteps partnerStatus rejectionReason videoKycStatus videoKycRejectionReason",
      )
      .lean();

    if (!user) {
      return Response.json(
        {
          message: "User not found",
        },
        {
          status: 404,
        },
      );
    }

    const vehicle = await Vehicle.findOne({ owner: user._id })
      .select("status rejectionReason pricingConfiguredAt")
      .lean();

    const vehicleReviewStatus = !vehicle?.pricingConfiguredAt
      ? "not_submitted"
      : vehicle.status;

    return Response.json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      partnerOnboardingSteps: user.partnerOnboardingSteps ?? 0,
      partnerStatus: user.partnerStatus ?? "pending",
      rejectionReason: user.rejectionReason ?? null,
      videoKycStatus: getEffectiveVideoKycStatus(user),
      videoKycRejectionReason: user.videoKycRejectionReason ?? null,
      vehicleReviewStatus,
      vehicleReviewRejectionReason: vehicle?.rejectionReason ?? null,
    });
  } catch (error) {
    console.error("Get current user error:", error);

    return Response.json(
      {
        message: "Unable to fetch the current user",
      },
      {
        status: 500,
      },
    );
  }
}
