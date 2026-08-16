export type ReviewDocument = {
  kind: "image" | "pdf";
  url: string;
};

export type PartnerReviewResponse = {
  partner: {
    email: string;
    name: string;
    partnerStatus: "pending" | "approved" | "rejected";
    rejectionReason: string | null;
  };
  vehicle: {
    model: string;
    number: string;
    type: "bike" | "car" | "loading" | "truck" | "auto";
  } | null;
  bank: {
    accountHolder: string;
    accountNumber: string;
    swiftBic: string;
    status: "not_added" | "added" | "verified";
  } | null;
  documents: {
    govId: ReviewDocument | null;
    license: ReviewDocument | null;
    registrationCert: ReviewDocument | null;
  } | null;
};
