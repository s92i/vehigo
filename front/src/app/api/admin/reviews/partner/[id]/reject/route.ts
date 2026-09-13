import { auth } from "@/auth";
import connectDb from "@/lib/db";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

type RejectRequestBody = {
  reason?: unknown;
};

export async function POST(
  req: NextRequest,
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

    let body: RejectRequestBody;

    try {
      body = (await req.json()) as RejectRequestBody;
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
        partnerStatus: { $in: ["pending", "rejected"] },
      },
      {
        $set: {
          partnerOnboardingSteps: 3,
          partnerStatus: "rejected",
          rejectionReason: reason,
        },
        $push: { reviewActivity: { kind: "partner", outcome: "rejected", at: new Date(), actor: session.user.email, reason } },
      },
      { new: true },
    )
      .select("partnerStatus rejectionReason")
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
        { $set: { status: "rejected", rejectionReason: reason } },
      ),
      Vehicle.updateMany(
        { owner: partnerId },
        {
          $set: {
            status: "rejected",
            rejectionReason: reason,
            isActive: false,
          },
        },
      ),
    ]);

    return Response.json(
      {
        message: "Partner rejected successfully",
        partnerStatus: "rejected" as const,
        rejectionReason: reason,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Partner rejection failed", error);

    return Response.json(
      { message: "Unable to reject partner" },
      { status: 500 },
    );
  }
}
