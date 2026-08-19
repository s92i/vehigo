import type { ReviewDocument } from "@/features/admin/partner-review/types";

export type VehicleReviewResponse = {
  partner: {
    email: string;
    name: string;
  };
  registrationCertificate: ReviewDocument | null;
  vehicle: {
    model: string;
    number: string;
    pricing: {
      baseFare: number;
      configuredAt: string | null;
      currency: "USD";
      pricePerKm: number;
      waitingCharge: number;
    };
    rejectionReason: string | null;
    status: "pending" | "approved" | "rejected";
    type: "bike" | "car" | "loading" | "truck" | "auto";
  };
};

export type VehicleReviewActionResponse = {
  message: string;
  partnerOnboardingSteps: number;
  rejectionReason: string | null;
  status: "approved" | "rejected";
};
