import { auth } from "@/auth";
import { normalizeLegacyPendingVideoKycQueue } from "@/features/video-kyc/server/status";
import connectDb from "@/lib/db";
import User from "@/models/user.model";

export async function GET() {
  try {
    const session = await auth();
    if (!session || !session.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    await connectDb();
    await normalizeLegacyPendingVideoKycQueue();

    const partners = await User.find({
      role: "partner",
      partnerStatus: "approved",
      videoKycStatus: { $in: ["pending", "in_progress"] },
    })
      .select("_id name email videoKycStatus videoKycRoomId updatedAt")
      .sort({ updatedAt: 1 })
      .lean();

    return Response.json(partners, {
      headers: { "Cache-Control": "private, no-store" },
      status: 200,
    });
  } catch (error) {
    console.error("Unable to load pending video KYC reviews", error);

    return Response.json(
      { message: "Unable to load pending video KYC reviews" },
      { status: 500 },
    );
  }
}
