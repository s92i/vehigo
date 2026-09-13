import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const partnerId = (await context.params).id;

    if (!isValidObjectId(partnerId)) {
      return Response.json({ message: "Invalid partner id" }, { status: 400 });
    }

    await connectDb();

    const partner = await User.findOne({
      _id: partnerId,
      role: "partner",
      partnerStatus: "approved",
      videoKycStatus: "approved",
      partnerOnboardingSteps: { $gte: 6 },
    })
      .select("_id")
      .lean();

    if (!partner) {
      return Response.json(
        { message: "This partner is not ready for vehicle review" },
        { status: 409 },
      );
    }

    const vehicle = await Vehicle.findOneAndUpdate(
      {
        owner: partnerId,
        status: "pending",
        pricingConfiguredAt: { $exists: true },
        baseFare: { $exists: true },
        pricePerKm: { $exists: true },
        waitingCharge: { $exists: true },
      },
      {
        $set: {
          isActive: true,
          reviewedAt: new Date(),
          status: "approved",
        },
        $unset: { rejectionReason: 1 },
        $push: { reviewActivity: { kind: "vehicle", outcome: "approved", at: new Date(), actor: session.user.email } },
      },
      { new: true },
    )
      .select("status")
      .lean();

    if (!vehicle) {
      return Response.json(
        { message: "This vehicle review is no longer pending" },
        { status: 409 },
      );
    }

    await User.updateOne(
      { _id: partnerId, role: "partner" },
      { $set: { partnerOnboardingSteps: 8 } },
    );

    return Response.json({
      message: "Vehicle approved and published",
      partnerOnboardingSteps: 8,
      rejectionReason: null,
      status: "approved" as const,
    });
  } catch (error) {
    console.error("Vehicle approval failed", error);

    return Response.json(
      { message: "Unable to approve vehicle" },
      { status: 500 },
    );
  }
}
