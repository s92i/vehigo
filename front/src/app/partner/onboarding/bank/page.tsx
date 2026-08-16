import BankForm from "@/features/partner/onboarding/components/BankForm";
import OnboardingShell from "@/features/partner/onboarding/components/OnboardingShell";
import { getCurrentOnboardingUser } from "@/features/partner/onboarding/server/current-user";
import type { BankFormValues } from "@/features/partner/onboarding/types";
import PartnerBank from "@/models/partnerBank.model";
import { redirect } from "next/navigation";

export default async function BankOnboardingPage() {
  const user = await getCurrentOnboardingUser();

  if (!user || user.role !== "partner") {
    redirect("/");
  }

  if (user.partnerOnboardingSteps < 2) {
    redirect("/partner/onboarding/documents");
  }

  const bank = await PartnerBank.findOne({ owner: user._id })
    .select("accountHolder accountNumber swiftBic")
    .lean();

  const initialValues: BankFormValues = {
    accountHolder: bank?.accountHolder ?? "",
    accountNumber: bank?.accountNumber ?? "",
    swiftBic: bank?.swiftBic ?? "",
    mobileNumber: user.mobileNumber ?? "",
  };

  return (
    <OnboardingShell
      backHref="/partner/onboarding/documents"
      step={3}
      title="Payout details"
      description="Choose where you want to receive partner payouts."
    >
      <BankForm initialValues={initialValues} />
    </OnboardingShell>
  );
}
