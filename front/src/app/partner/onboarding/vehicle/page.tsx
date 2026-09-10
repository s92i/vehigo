import VehicleForm from "@/features/partner/onboarding/components/VehicleForm";
import OnboardingShell from "@/features/partner/onboarding/components/OnboardingShell";
import { getCurrentOnboardingUser } from "@/features/partner/onboarding/server/current-user";
import type { VehicleFormValues } from "@/features/partner/onboarding/types";
import { isVehicleType } from "@/features/partner/onboarding/validation";
import Vehicle from "@/models/vehicle.model";
import { redirect } from "next/navigation";

export default async function VehicleOnboardingPage() {
  const user = await getCurrentOnboardingUser();

  if (!user || user.role === "admin") {
    redirect("/");
  }

  const vehicle = await Vehicle.findOne({ owner: user._id })
    .select("type number model imageUrl")
    .lean();

  const initialValues: VehicleFormValues = {
    imageUrl: vehicle?.imageUrl,
    type:
      typeof vehicle?.type === "string" && isVehicleType(vehicle.type)
        ? vehicle.type
        : "",
    number: vehicle?.number ?? "",
    model: vehicle?.model ?? "",
  };

  return (
    <OnboardingShell
      backHref="/"
      step={1}
      title="Vehicle details"
      description="Tell us which vehicle you want to list."
    >
      <VehicleForm initialValues={initialValues} />
    </OnboardingShell>
  );
}
