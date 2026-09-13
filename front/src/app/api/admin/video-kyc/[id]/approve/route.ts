import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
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

    const partner = await User.findOneAndUpdate(
      {
        _id: partnerId,
        role: "partner",
        partnerStatus: "approved",
        videoKycStatus: { $in: ["pending", "in_progress"] },
      },
      {
        $set: { videoKycStatus: "approved" },
        $max: { partnerOnboardingSteps: 5 },
        $push: { reviewActivity: { kind: "identity", outcome: "approved", at: new Date(), actor: session.user.email } },
        $unset: { videoKycRejectionReason: 1 },
      },
      { new: true },
    )
      .select("partnerOnboardingSteps videoKycStatus")
      .lean();

    if (!partner) {
      const existingPartner = await User.findOne({
        _id: partnerId,
        role: "partner",
      })
        .select("videoKycStatus")
        .lean();

      if (!existingPartner) {
        return Response.json({ message: "Partner not found" }, { status: 404 });
      }

      return Response.json(
        {
          message: `Video KYC is already ${existingPartner.videoKycStatus.replaceAll("_", " ")}`,
        },
        { status: 409 },
      );
    }

    return Response.json({
      message: "Video KYC approved successfully",
      partnerOnboardingSteps: partner.partnerOnboardingSteps,
      rejectionReason: null,
      status: partner.videoKycStatus,
    });
  } catch (error) {
    console.error("Video KYC approval failed", error);
    return Response.json(
      { message: "Unable to approve video KYC" },
      { status: 500 },
    );
  }
}
