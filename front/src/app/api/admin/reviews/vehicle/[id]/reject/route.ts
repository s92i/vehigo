import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

type RejectVehicleBody = {
  reason?: unknown;
};

export async function POST(
  req: NextRequest,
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

    let body: RejectVehicleBody;

    try {
      body = (await req.json()) as RejectVehicleBody;
    } catch {
      return Response.json({ message: "Invalid request body" }, { status: 400 });
    }

    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!reason) {
      return Response.json(
        { message: "A rejection reason is required" },
        { status: 400 },
      );
    }

    if (reason.length > 500) {
      return Response.json(
        { message: "Rejection reason must be 500 characters or fewer" },
        { status: 400 },
      );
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
      },
      {
        $set: {
          isActive: false,
          rejectionReason: reason,
          reviewedAt: new Date(),
          status: "rejected",
        },
        $push: { reviewActivity: { kind: "vehicle", outcome: "rejected", at: new Date(), actor: session.user.email, reason } },
      },
      { new: true },
    )
      .select("status rejectionReason")
      .lean();

    if (!vehicle) {
      return Response.json(
        { message: "This vehicle review is no longer pending" },
        { status: 409 },
      );
    }

    await User.updateOne(
      { _id: partnerId, role: "partner" },
      { $set: { partnerOnboardingSteps: 6 } },
    );

    return Response.json({
      message: "Vehicle changes requested",
      partnerOnboardingSteps: 6,
      rejectionReason: reason,
      status: "rejected" as const,
    });
  } catch (error) {
    console.error("Vehicle rejection failed", error);

    return Response.json(
      { message: "Unable to reject vehicle" },
      { status: 500 },
    );
  }
}
