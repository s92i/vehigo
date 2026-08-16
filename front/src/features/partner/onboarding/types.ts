import type { VehicleType } from "./validation";

export type PartnerDocumentField =
  | "govId"
  | "license"
  | "registrationCert";

export type VehicleFormValues = {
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

