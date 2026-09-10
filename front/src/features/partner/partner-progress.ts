import type { UserProfile } from "@/redux/userSlice";

export const isPartnerReady = (user: UserProfile) =>
  user.role === "partner" &&
  user.partnerOnboardingSteps >= 8 &&
  user.partnerStatus === "approved" &&
  user.videoKycStatus === "approved" &&
  user.vehicleReviewStatus === "approved";

export type PartnerStep = {
  description: string;
  id: number;
  route?: string;
  title: string;
};

export type PartnerStepState = "completed" | "current" | "locked";

export const PARTNER_STEPS: PartnerStep[] = [
  {
    id: 1,
    title: "Vehicle",
    description: "Add the vehicle you want to list",
    route: "/partner/onboarding/vehicle",
  },
  {
    id: 2,
    title: "Documents",
    description: "Provide identity and vehicle documents",
    route: "/partner/onboarding/documents",
  },
  {
    id: 3,
    title: "Bank",
    description: "Set up your payout account",
    route: "/partner/onboarding/bank",
  },
  {
    id: 4,
    title: "Review",
    description: "Our team reviews your application",
  },
  {
    id: 5,
    title: "Video KYC",
    description: "Complete a scheduled identity call",
    route: "/video-kyc",
  },
  {
    id: 6,
    title: "Pricing",
    description: "Configure fares for your vehicle",
  },
  {
    id: 7,
    title: "Final Review",
    description: "Complete the final compliance check",
  },
  {
    id: 8,
    title: "Live",
    description: "Start receiving bookings",
  },
];

const TOTAL_STEPS = PARTNER_STEPS.length;

const clampCompletedSteps = (value: number) =>
  Math.min(TOTAL_STEPS, Math.max(0, Math.floor(value)));

export const getPartnerProgress = ({
  completedSteps,
  reviewStatus,
}: {
  completedSteps: number;
  reviewStatus: "approved" | "pending" | "rejected";
}) => {
  const savedCompletedSteps = clampCompletedSteps(completedSteps);
  const effectiveCompletedSteps =
    reviewStatus === "approved"
      ? Math.max(4, savedCompletedSteps)
      : savedCompletedSteps;
  const currentStep =
    effectiveCompletedSteps < TOTAL_STEPS
      ? PARTNER_STEPS[effectiveCompletedSteps]
      : null;
  const completionPercentage = Math.round(
    (effectiveCompletedSteps / TOTAL_STEPS) * 100,
  );
  const connectorPercentage =
    effectiveCompletedSteps >= TOTAL_STEPS
      ? 100
      : (effectiveCompletedSteps / (TOTAL_STEPS - 1)) * 100;

  return {
    completedSteps: effectiveCompletedSteps,
    completionPercentage,
    connectorPercentage,
    currentStep,
    isLive: effectiveCompletedSteps === TOTAL_STEPS,
    steps: PARTNER_STEPS.map((step) => ({
      ...step,
      state: (
        step.id <= effectiveCompletedSteps
          ? "completed"
          : step.id === effectiveCompletedSteps + 1
            ? "current"
            : "locked"
      ) as PartnerStepState,
    })),
    totalSteps: TOTAL_STEPS,
  };
};
