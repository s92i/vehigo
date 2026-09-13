import { auth } from "@/auth";
import connectDb from "@/lib/db";
import { isTigrisObjectKey } from "@/lib/tigris";
import { createVideoKycRoomId } from "@/lib/agora";
import PartnerBank from "@/models/partnerBank.model";
import PartnerDocs from "@/models/partnerDocs.model";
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

    if (!session || !session.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const partnerId = (await context.params).id;

    if (!isValidObjectId(partnerId)) {
      return Response.json({ message: "Invalid partner id" }, { status: 400 });
    }

    await connectDb();

    const [application, vehicle, documents, bank] = await Promise.all([
      User.findOne({ _id: partnerId, role: "partner" })
        .select(
          "partnerOnboardingSteps partnerStatus videoKycStatus videoKycRoomId",
        )
        .lean(),
      Vehicle.findOne({ owner: partnerId }).select("_id").lean(),
      PartnerDocs.findOne({ owner: partnerId })
        .select("govId license registrationCert")
        .lean(),
      PartnerBank.findOne({ owner: partnerId }).select("_id").lean(),
    ]);

    if (!application) {
      return Response.json({ message: "Partner not found" }, { status: 404 });
    }

    const applicationComplete =
      application.partnerOnboardingSteps >= 3 &&
      Boolean(vehicle) &&
      Boolean(bank) &&
      isTigrisObjectKey(documents?.govId) &&
      isTigrisObjectKey(documents?.license) &&
      isTigrisObjectKey(documents?.registrationCert);

    if (!applicationComplete) {
      return Response.json(
        { message: "The partner application is incomplete" },
        { status: 409 },
      );
    }

    const videoKycStatus = ["pending", "in_progress", "approved"].includes(
      application.videoKycStatus,
    )
      ? application.videoKycStatus
      : "pending";
    const videoKycRoomId =
      application.videoKycRoomId || createVideoKycRoomId(partnerId);

    const partner = await User.findOneAndUpdate(
      {
        _id: partnerId,
        role: "partner",
        partnerOnboardingSteps: { $gte: 3 },
        partnerStatus: { $in: ["pending", "approved"] },
      },
      {
        $set: {
          partnerStatus: "approved",
          videoKycRoomId,
          videoKycStatus,
        },
        $max: { partnerOnboardingSteps: 4 },
        $push: { reviewActivity: { kind: "partner", outcome: "approved", at: new Date(), actor: session.user.email } },
        $unset: { rejectionReason: 1, videoKycRejectionReason: 1 },
      },
      { new: true },
    )
      .select(
        "partnerOnboardingSteps partnerStatus videoKycStatus videoKycRoomId",
      )
      .lean();

    if (!partner) {
      const existingPartner = await User.findOne({
        _id: partnerId,
        role: "partner",
      })
        .select("partnerStatus")
        .lean();

      if (!existingPartner) {
        return Response.json({ message: "Partner not found" }, { status: 404 });
      }

      return Response.json(
        { message: `Partner is already ${existingPartner.partnerStatus}` },
        { status: 409 },
      );
    }

    await Promise.all([
      PartnerDocs.updateOne(
        { owner: partnerId },
        {
          $set: { status: "approved" },
          $unset: { rejectionReason: 1 },
        },
      ),
      Vehicle.updateMany(
        { owner: partnerId },
        {
          $set: { status: "pending", isActive: false },
          $unset: {
            rejectionReason: 1,
            reviewSubmittedAt: 1,
            reviewedAt: 1,
          },
        },
      ),
      PartnerBank.updateOne(
        { owner: partnerId },
        { $set: { status: "verified" } },
      ),
    ]);

    return Response.json(
      {
        message: "Partner approved successfully",
        partnerOnboardingSteps: partner.partnerOnboardingSteps,
        partnerStatus: "approved" as const,
        rejectionReason: null,
        videoKycStatus: partner.videoKycStatus,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Partner approval failed", error);

    return Response.json(
      { message: "Unable to approve partner" },
      { status: 500 },
    );
  }
}
