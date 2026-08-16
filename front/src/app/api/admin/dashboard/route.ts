import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    await connectDb();

    const session = await auth();
    if (!session || !session.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const [
      totalPartners,
      totalApprovedPartners,
      totalPendingPartners,
      totalRejectedPartners,
      pendingPartnerUsers,
    ] = await Promise.all([
      User.countDocuments({ role: "partner" }),
      User.countDocuments({ role: "partner", partnerStatus: "approved" }),
      User.countDocuments({ role: "partner", partnerStatus: "pending" }),
      User.countDocuments({ role: "partner", partnerStatus: "rejected" }),
      User.find({
        role: "partner",
        partnerStatus: "pending",
        partnerOnboardingSteps: 3,
      })
        .select("_id name email")
        .lean(),
    ]);
    const partnerIds = pendingPartnerUsers.map((p) => p._id);
    const partnerVehicles = await Vehicle.find({ owner: { $in: partnerIds } })
      .select("owner type")
      .lean();
    const vehicleTypeMap = new Map(
      partnerVehicles.map((v) => [String(v.owner), v.type]),
    );
    const pendingPartnerReviews = pendingPartnerUsers.map((p) => ({
      _id: p._id,
      name: p.name,
      email: p.email,
      vehicleType: vehicleTypeMap.get(String(p._id)),
    }));

    return NextResponse.json(
      {
        stats: {
          totalPartners,
          totalApprovedPartners,
          totalPendingPartners,
          totalRejectedPartners,
        },
        pendingPartnerReviews,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Unable to load admin dashboard", error);

    return NextResponse.json(
      { message: "Unable to load admin dashboard" },
      { status: 500 },
    );
  }
}
