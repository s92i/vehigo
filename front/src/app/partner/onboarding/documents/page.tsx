import DocumentsForm from "@/features/partner/onboarding/components/DocumentsForm";
import OnboardingShell from "@/features/partner/onboarding/components/OnboardingShell";
import { getCurrentOnboardingUser } from "@/features/partner/onboarding/server/current-user";
import type { PartnerDocumentField } from "@/features/partner/onboarding/types";
import { isTigrisObjectKey } from "@/lib/tigris";
import PartnerDocs from "@/models/partnerDocs.model";
import { redirect } from "next/navigation";

export default async function DocumentsOnboardingPage() {
  const user = await getCurrentOnboardingUser();

  if (!user || user.role !== "partner") {
    redirect("/");
  }

  if (user.partnerOnboardingSteps < 1) {
    redirect("/partner/onboarding/vehicle");
  }

  const documents = await PartnerDocs.findOne({ owner: user._id })
    .select("govId license registrationCert")
    .lean();

  const initialDocuments: Record<PartnerDocumentField, boolean> = {
    govId: isTigrisObjectKey(documents?.govId),
    license: isTigrisObjectKey(documents?.license),
    registrationCert: isTigrisObjectKey(documents?.registrationCert),
  };

  return (
    <OnboardingShell
      backHref="/partner/onboarding/vehicle"
      step={2}
      title="Verification documents"
      description="Upload clear copies so our team can review your application."
    >
      <DocumentsForm
        initialDocuments={initialDocuments}
        rejectionReason={
          user.partnerStatus === "rejected" ? user.rejectionReason ?? null : null
        }
      />
    </OnboardingShell>
  );
}
