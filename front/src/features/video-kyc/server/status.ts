import "server-only";

import User, {
  type IUser,
  type VideoKycStatus,
} from "@/models/user.model";

type PartnerVideoKycState = {
  partnerOnboardingSteps: number;
  partnerStatus: IUser["partnerStatus"];
  role: IUser["role"];
  videoKycStatus?: VideoKycStatus | null;
};

const getLegacyPendingVideoKycFilter = () => ({
  role: "partner" as const,
  partnerStatus: "approved" as const,
  partnerOnboardingSteps: { $gte: 3, $lt: 5 },
  $or: [
    { videoKycStatus: { $exists: false } },
    { videoKycStatus: null },
    { videoKycStatus: "not_required" as const },
  ],
});

export const getEffectiveVideoKycStatus = (
  partner: PartnerVideoKycState,
): VideoKycStatus => {
  const storedStatus = partner.videoKycStatus ?? "not_required";
  const hasReachedVideoKyc =
    partner.role === "partner" &&
    partner.partnerStatus === "approved" &&
    partner.partnerOnboardingSteps >= 3 &&
    partner.partnerOnboardingSteps < 5;

  return hasReachedVideoKyc && storedStatus === "not_required"
    ? "pending"
    : storedStatus;
};

export const normalizeLegacyPendingVideoKycQueue = async () => {
  await User.updateMany(getLegacyPendingVideoKycFilter(), {
    $set: { videoKycStatus: "pending" },
    $max: { partnerOnboardingSteps: 4 },
    $unset: { videoKycRejectionReason: 1 },
  });
};

export const normalizePartnerVideoKycStatus = async (partner: IUser) => {
  const effectiveStatus = getEffectiveVideoKycStatus(partner);

  if (effectiveStatus !== partner.videoKycStatus) {
    await User.updateOne(
      { _id: partner._id, ...getLegacyPendingVideoKycFilter() },
      {
        $set: { videoKycStatus: effectiveStatus },
        $max: { partnerOnboardingSteps: 4 },
        $unset: { videoKycRejectionReason: 1 },
      },
    );
    partner.videoKycStatus = effectiveStatus;
    partner.videoKycRejectionReason = undefined;
  }

  return effectiveStatus;
};
