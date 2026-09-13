import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

type RejectVideoKycBody = {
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

    let body: RejectVideoKycBody;

    try {
      body = (await req.json()) as RejectVideoKycBody;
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

    const partner = await User.findOneAndUpdate(
      {
        _id: partnerId,
        role: "partner",
        partnerStatus: "approved",
        videoKycStatus: { $in: ["pending", "in_progress"] },
      },
      {
        $set: {
          partnerOnboardingSteps: 4,
          videoKycRejectionReason: reason,
          videoKycStatus: "rejected",
        },
        $push: { reviewActivity: { kind: "identity", outcome: "rejected", at: new Date(), actor: session.user.email, reason } },
      },
      { new: true },
    )
      .select("partnerOnboardingSteps videoKycRejectionReason videoKycStatus")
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
      message: "Video KYC rejected",
      partnerOnboardingSteps: partner.partnerOnboardingSteps,
      rejectionReason: partner.videoKycRejectionReason,
      status: partner.videoKycStatus,
    });
  } catch (error) {
    console.error("Video KYC rejection failed", error);
    return Response.json(
      { message: "Unable to reject video KYC" },
      { status: 500 },
    );
  }
}
