import type { VehicleType } from "./validation";

export type PartnerDocumentField = "govId" | "license" | "registrationCert";

export type VehicleFormValues = {
  imageUrl?: string;
  type: VehicleType | "";
  number: string;
  model: string;
};

export type BankFormValues = {
  accountHolder: string;
  accountNumber: string;
  swiftBic: string;
  mobileNumber: string;
};

export type PricingFormValues = {
  baseFare: string;
  pricePerKm: string;
  waitingCharge: string;
};

export type PricingVehicleSummary = {
  imageUrl?: string;
  model: string;
  number: string;
  type: VehicleType;
};

export type OnboardingProgressResponse = {
  partnerOnboardingSteps: number;
};

export type VehicleSubmissionResponse = OnboardingProgressResponse & {
  role: "partner";
};

export type DocumentSubmissionResponse = OnboardingProgressResponse & {
  documents: Record<PartnerDocumentField, boolean>;
};

export type BankSubmissionResponse = OnboardingProgressResponse & {
  partnerStatus: "pending";
  rejectionReason: null;
};

export type PricingSubmissionResponse = OnboardingProgressResponse & {
  pricing: {
    baseFare: number;
    currency: "USD";
    pricePerKm: number;
    waitingCharge: number;
  };
  vehicleReview: {
    rejectionReason: null;
    status: "pending" | "approved";
  };
};

export type PricingDetailsResponse = {
  pricing: {
    baseFare: number | null;
    configuredAt: string | null;
    currency: "USD";
    pricePerKm: number | null;
    waitingCharge: number | null;
  };
  vehicle: PricingVehicleSummary;
  isActive?: boolean;
  vehicleReview: {
    rejectionReason: string | null;
    status: "pending" | "approved" | "rejected";
  };
};
