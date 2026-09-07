import { auth } from "@/auth";
import { normalizePartnerVideoKycStatus } from "@/features/video-kyc/server/status";
import type {
  VideoCallCredentials,
  VideoKycSession,
} from "@/features/video-kyc/types";
import {
  AgoraConfigurationError,
  createAgoraToken,
  createVideoKycRoomId,
} from "@/lib/agora";
import connectDb from "@/lib/db";
import User, { type IUser } from "@/models/user.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "private, no-store" };

class VideoKycRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "VideoKycRequestError";
  }
}

type VideoKycAccess = {
  partner: IUser;
  requester: IUser;
};

const getVideoKycAccess = async (
  requestedPartnerId: unknown,
): Promise<VideoKycAccess> => {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();

  if (!email) {
    throw new VideoKycRequestError("Unauthorized", 401);
  }

  await connectDb();

  const requester = await User.findOne({ email });

  if (!requester) {
    throw new VideoKycRequestError("User not found", 404);
  }

  if (requester.role === "partner") {
    return { partner: requester, requester };
  }

  if (requester.role !== "admin") {
    throw new VideoKycRequestError("Partner or admin access required", 403);
  }

  if (
    typeof requestedPartnerId !== "string" ||
    !isValidObjectId(requestedPartnerId)
  ) {
    throw new VideoKycRequestError("A valid partner id is required", 400);
  }

  const partner = await User.findOne({
    _id: requestedPartnerId,
    role: "partner",
  });

  if (!partner) {
    throw new VideoKycRequestError("Partner not found", 404);
  }

  return { partner, requester };
};

const ensureRoomId = async (partner: IUser) => {
  if (partner.videoKycRoomId) {
    return partner.videoKycRoomId;
  }

  const roomId = createVideoKycRoomId(partner._id.toString());
  const updatedPartner = await User.findOneAndUpdate(
    {
      _id: partner._id,
      $or: [
        { videoKycRoomId: { $exists: false } },
        { videoKycRoomId: null },
        { videoKycRoomId: "" },
      ],
    },
    { $set: { videoKycRoomId: roomId } },
    { new: true },
  ).select("videoKycRoomId");

  if (updatedPartner?.videoKycRoomId) {
    return updatedPartner.videoKycRoomId;
  }

  const currentPartner = await User.findById(partner._id)
    .select("videoKycRoomId")
    .lean();

  if (!currentPartner?.videoKycRoomId) {
    throw new Error("Unable to create the video KYC room");
  }

  return currentPartner.videoKycRoomId;
};

const errorResponse = (error: unknown) => {
  if (error instanceof VideoKycRequestError) {
    return Response.json(
      { message: error.message },
      { headers: PRIVATE_RESPONSE_HEADERS, status: error.status },
    );
  }

  if (error instanceof AgoraConfigurationError) {
    console.error(
      "Video KYC configuration error: check the server Agora configuration",
    );
    return Response.json(
      { message: "Video verification is temporarily unavailable" },
      { headers: PRIVATE_RESPONSE_HEADERS, status: 503 },
    );
  }

  console.error("Video KYC request failed", error);
  return Response.json(
    { message: "Unable to load the video verification session" },
    { headers: PRIVATE_RESPONSE_HEADERS, status: 500 },
  );
};

const hasReachedVideoKyc = (partner: IUser) =>
  partner.partnerStatus === "approved" && partner.partnerOnboardingSteps >= 4;

export async function GET(req: NextRequest) {
  try {
    const requestedPartnerId = req.nextUrl.searchParams.get("partnerId");
    const { partner, requester } = await getVideoKycAccess(requestedPartnerId);
    const status = await normalizePartnerVideoKycStatus(partner);
    const includeCredentials =
      req.nextUrl.searchParams.get("credentials") !== "false";
    const canJoin =
      hasReachedVideoKyc(partner) &&
      (status === "pending" || status === "in_progress");
    let call: VideoCallCredentials | null = null;

    if (includeCredentials && canJoin) {
      const roomId = await ensureRoomId(partner);
      const userId = `${requester.role}-${requester._id.toString()}`;
      const credentials = createAgoraToken(roomId, userId);

      call = {
        appId: credentials.appId,
        expiresAt: credentials.expiresAt,
        roomId,
        token: credentials.token,
        userId,
        userName: requester.name,
      };
    }

    return Response.json(
      {
        call,
        partner: {
          email: partner.email,
          id: partner._id.toString(),
          name: partner.name,
        },
        rejectionReason: partner.videoKycRejectionReason ?? null,
        requesterRole: requester.role === "admin" ? "admin" : "partner",
        status,
      } satisfies VideoKycSession,
      {
        headers: PRIVATE_RESPONSE_HEADERS,
        status: 200,
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

type VideoKycActionBody = {
  action?: unknown;
  partnerId?: unknown;
};

export async function POST(req: NextRequest) {
  try {
    let body: VideoKycActionBody;

    try {
      const parsedBody: unknown = await req.json();

      if (
        !parsedBody ||
        typeof parsedBody !== "object" ||
        Array.isArray(parsedBody)
      ) {
        throw new Error("Invalid request body");
      }

      body = parsedBody as VideoKycActionBody;
    } catch {
      throw new VideoKycRequestError("Invalid request body", 400);
    }

    const { partner, requester } = await getVideoKycAccess(body.partnerId);

    if (body.action === "start") {
      await normalizePartnerVideoKycStatus(partner);

      if (!hasReachedVideoKyc(partner)) {
        throw new VideoKycRequestError(
          "Your application must be approved before video verification",
          409,
        );
      }

      const updatedPartner = await User.findOneAndUpdate(
        {
          _id: partner._id,
          partnerStatus: "approved",
          partnerOnboardingSteps: { $gte: 4 },
          videoKycStatus: { $in: ["pending", "in_progress"] },
        },
        { $set: { videoKycStatus: "in_progress" } },
        { new: true },
      )
        .select("videoKycStatus")
        .lean();

      if (!updatedPartner) {
        throw new VideoKycRequestError(
          "This video verification session is no longer active",
          409,
        );
      }

      return Response.json(
        { status: updatedPartner.videoKycStatus },
        { headers: PRIVATE_RESPONSE_HEADERS },
      );
    }

    if (body.action === "retry") {
      if (requester.role !== "partner" || !requester._id.equals(partner._id)) {
        throw new VideoKycRequestError(
          "Only the partner can request another verification call",
          403,
        );
      }

      const roomId = createVideoKycRoomId(partner._id.toString());
      const updatedPartner = await User.findOneAndUpdate(
        {
          _id: partner._id,
          partnerStatus: "approved",
          partnerOnboardingSteps: { $gte: 4 },
          videoKycStatus: "rejected",
        },
        {
          $set: {
            partnerOnboardingSteps: 4,
            videoKycRoomId: roomId,
            videoKycStatus: "pending",
          },
          $unset: { videoKycRejectionReason: 1 },
        },
        { new: true },
      )
        .select("videoKycStatus")
        .lean();

      if (!updatedPartner) {
        throw new VideoKycRequestError(
          "Another verification call cannot be requested for this session",
          409,
        );
      }

      return Response.json(
        { status: updatedPartner.videoKycStatus },
        { headers: PRIVATE_RESPONSE_HEADERS },
      );
    }

    throw new VideoKycRequestError("Unsupported video KYC action", 400);
  } catch (error) {
    return errorResponse(error);
  }
}
