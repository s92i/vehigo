"use client";

import { RootState } from "@/redux/store";
import { useSelector } from "react-redux";
import { motion } from "motion/react";
import {
  BadgeCheck,
  Check,
  Clock3,
  LoaderCircle,
  Lock,
  TriangleAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";

type Step = {
  id: number;
  title: string;
  route?: string;
};

const STEPS: Step[] = [
  { id: 1, title: "Vehicle", route: "/partner/onboarding/vehicle" },
  { id: 2, title: "Documents", route: "/partner/onboarding/documents" },
  { id: 3, title: "Bank", route: "/partner/onboarding/bank" },
  { id: 4, title: "Review" },
  { id: 5, title: "Video KYC" },
  { id: 6, title: "Pricing" },
  { id: 7, title: "Final Review" },
  { id: 8, title: "Live" },
];

const TOTAL_STEPS = STEPS.length;

function PartnerDashboard() {
  const router = useRouter();

  const { userData } = useSelector((state: RootState) => state.user);

  if (!userData) {
    return (
      <div className="grid min-h-screen place-items-center bg-linear-to-br from-gray-100 to-gray-200 text-gray-500">
        <div className="flex items-center gap-3 text-sm font-medium">
          <LoaderCircle className="animate-spin" size={20} />
          Loading your partner account…
        </div>
      </div>
    );
  }

  const activeStep = Math.min(
    TOTAL_STEPS,
    userData.partnerOnboardingSteps + 1,
  );
  const showReviewStatus = userData.partnerOnboardingSteps >= 3;

  const goToStep = (step: Step) => {
    if (step.route && step.id <= activeStep) {
      router.push(step.route);
    }
  };

  const progressPercentage = ((activeStep - 1) / (TOTAL_STEPS - 1)) * 100;

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-100 to-gray-200 px-4 pt-28 pb-20">
      <div className="max-w-7xl mx-auto space-y-16">
        <div>
          <h1 className="text-4xl font-bold">Partner Onboarding</h1>
          <p className="text-gray-600 mt-3">
            Complete all steps to activate your account
          </p>
        </div>
        {showReviewStatus && (
          <div
            className={`rounded-3xl border p-6 shadow-sm ${
              userData.partnerStatus === "approved"
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : userData.partnerStatus === "rejected"
                  ? "border-red-200 bg-red-50 text-red-950"
                  : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
            role="status"
          >
            <div className="flex items-start gap-3">
              {userData.partnerStatus === "approved" ? (
                <BadgeCheck className="mt-0.5 shrink-0" size={22} />
              ) : userData.partnerStatus === "rejected" ? (
                <TriangleAlert className="mt-0.5 shrink-0" size={22} />
              ) : (
                <Clock3 className="mt-0.5 shrink-0" size={22} />
              )}
              <div>
                <p className="font-semibold">
                  {userData.partnerStatus === "approved"
                    ? "Your partner account is approved"
                    : userData.partnerStatus === "rejected"
                      ? "Your application needs changes"
                      : "Your application is under review"}
                </p>
                <p className="mt-1 text-sm opacity-75">
                  {userData.partnerStatus === "approved"
                    ? "Your verification is complete and your account is ready."
                    : userData.partnerStatus === "rejected"
                      ? userData.rejectionReason ??
                        "Review your application details before submitting again."
                      : "We’ll update this page after an administrator completes the review."}
                </p>
              </div>
            </div>
          </div>
        )}
        <div className="bg-white rounded-3xl p-10 shadow-xl border overflow-x-auto">
          <div className="relative min-w-[800px]">
            <div className="absolute top-7 left-0 w-full h-[3px] bg-gray-200 rounded-full" />
            <motion.div
              animate={{ width: `${progressPercentage}%` }}
              transition={{ duration: 0.6 }}
              className="absolute top-7 left-0 h-[3px] bg-black rounded-full"
            />
            <div className="relative flex justify-between">
              {STEPS.map((s) => {
                const completed = s.id < activeStep;
                const active = s.id == activeStep;
                const locked = s.id > activeStep;

                return (
                  <motion.div
                    key={s.id}
                    whileHover={!locked ? { scale: 1.1 } : {}}
                    className="flex flex-col items-center z-10 cursor-pointer"
                    onClick={() => goToStep(s)}
                  >
                    <div
                      className={`w-14 h-14 rounded-full flex items-center justify-center border-2 transition-all ${completed ? "bg-black text-white border-black" : active ? "border-black bg-white" : "border-gray-300 text-gray-400 bg-white"}`}
                    >
                      {completed ? (
                        <Check size={20} />
                      ) : locked ? (
                        <Lock size={20} />
                      ) : (
                        s.id
                      )}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-center">
                      {s.title}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PartnerDashboard;
