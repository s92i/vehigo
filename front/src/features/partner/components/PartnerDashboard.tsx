"use client";

import {
  getPartnerProgress,
  isPartnerReady,
  type PartnerStepState,
} from "@/features/partner/partner-progress";
import PricingForm from "@/features/partner/onboarding/components/PricingForm";
import PartnerHome from "./PartnerHome";
import PartnerOperations from "@/features/rides/components/PartnerOperations";
import { useAppSelector } from "@/redux/store";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Clock3,
  LoaderCircle,
  Lock,
  TriangleAlert,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

function StepMarker({ id, state }: { id: number; state: PartnerStepState }) {
  return (
    <span
      className={`relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition sm:h-14 sm:w-14 ${
        state === "completed"
          ? "border-black bg-black text-white shadow-[0_8px_24px_rgba(15,23,42,0.2)]"
          : state === "current"
            ? "border-black bg-white text-black ring-4 ring-black/10"
            : "border-slate-200 bg-white text-slate-400"
      }`}
      aria-hidden="true"
    >
      {state === "completed" ? (
        <Check size={19} strokeWidth={2.6} />
      ) : state === "locked" ? (
        <Lock size={17} />
      ) : (
        id
      )}
    </span>
  );
}

function StepLink({
  children,
  className,
  onClick,
  route,
  state,
}: {
  children: ReactNode;
  className: string;
  onClick?: () => void;
  route?: string;
  state: PartnerStepState;
}) {
  if (onClick && state !== "locked") {
    return (
      <button type="button" onClick={onClick} className={className}>
        {children}
      </button>
    );
  }

  if (route && state !== "locked") {
    return (
      <Link href={route} className={className}>
        {children}
      </Link>
    );
  }

  return <div className={className}>{children}</div>;
}

export default function PartnerDashboard({ showOperations = false }: { showOperations?: boolean }) {
  const [pricingOpen, setPricingOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const userData = useAppSelector((state) => state.user.userData);

  if (!userData) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 text-slate-500">
        <div
          className="flex items-center gap-3 text-sm font-medium"
          role="status"
        >
          <LoaderCircle className="animate-spin" size={20} />
          Loading your partner account…
        </div>
      </main>
    );
  }

  const ready = isPartnerReady(userData);
  if (ready && !showOnboarding) {
    return (
      <PartnerHome
        key={userData.id}
        user={userData}
        onViewOnboarding={() => setShowOnboarding(true)}
      />
    );
  }

  const progress = getPartnerProgress({
    completedSteps: userData.partnerOnboardingSteps,
    reviewStatus: userData.partnerStatus,
  });
  const reviewReached = userData.partnerOnboardingSteps >= 3;
  const reviewApproved = userData.partnerStatus === "approved";
  const reviewRejected = userData.partnerStatus === "rejected";
  const videoKycPending = userData.videoKycStatus === "pending";
  const videoKycInProgress = userData.videoKycStatus === "in_progress";
  const videoKycApproved = userData.videoKycStatus === "approved";
  const videoKycRejected = userData.videoKycStatus === "rejected";
  const videoKycReady = videoKycPending || videoKycInProgress;
  const finalReviewCurrent = progress.currentStep?.id === 7;
  const vehicleReviewRejected = userData.vehicleReviewStatus === "rejected";
  const vehicleReviewPending = userData.vehicleReviewStatus === "pending";
  const currentStepNeedsAttention =
    (progress.currentStep?.id === 4 && reviewRejected) ||
    (progress.currentStep?.id === 5 && videoKycRejected) ||
    (finalReviewCurrent && vehicleReviewRejected);

  const currentStageNote = progress.isLive
    ? "Your onboarding is complete and your vehicle is live."
    : progress.currentStep?.id === 4
      ? reviewRejected
        ? "Update the requested details and resubmit your application."
        : "No action is needed while our team reviews your application."
      : progress.currentStep?.id === 5
        ? videoKycRejected
          ? (userData.videoKycRejectionReason ??
            "Review the feedback and request another verification call.")
          : videoKycInProgress
            ? "Your verification room is active. Rejoin if the call was interrupted."
            : "Your secure Video KYC room is ready. Join when an admin is available."
        : finalReviewCurrent
          ? vehicleReviewRejected
            ? (userData.vehicleReviewRejectionReason ??
              "Review the requested changes, update your pricing, and resubmit.")
            : vehicleReviewPending
              ? "Your vehicle and pricing are with the admin team for final review."
              : "Your pricing is saved. No action is needed while we complete the final review."
          : progress.currentStep?.id === 6 && videoKycApproved
            ? "Set a base fare, distance rate, and waiting charge for your vehicle."
            : videoKycApproved
              ? "Video KYC is complete. Continue with the next onboarding stage."
              : "This stage will unlock after the previous milestone is completed.";

  return (
    <>
      <main className="min-h-screen bg-slate-100 px-4 pb-20 pt-28">
        <div className="mx-auto max-w-7xl space-y-8">
          {showOperations && <PartnerOperations />}
          {ready && (
            <button
              type="button"
              onClick={() => setShowOnboarding(false)}
              className="rounded-full bg-white px-5 py-3 text-sm font-semibold shadow-sm hover:bg-emerald-50 cursor-pointer"
            >
              ← Back to partner home
            </button>
          )}
          <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                Partner centre
              </p>
              <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
                Partner onboarding
              </h1>
              <p className="mt-3 max-w-2xl text-slate-600">
                Follow every milestone from vehicle registration to going live.
                Completed setup steps remain available if you need to update
                them.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm lg:min-w-72">
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="font-semibold text-slate-700">
                  Overall progress
                </span>
                <span className="font-bold text-black">
                  {progress.completionPercentage}%
                </span>
              </div>
              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"
                role="progressbar"
                aria-label="Partner onboarding completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.completionPercentage}
              >
                <motion.div
                  initial={false}
                  animate={{ width: `${progress.completionPercentage}%` }}
                  transition={{ duration: 0.55, ease: "easeOut" }}
                  className="h-full rounded-full bg-black"
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {progress.completedSteps} of {progress.totalSteps} stages
                complete
              </p>
            </div>
          </header>

          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-7">
            <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold">Your onboarding flow</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Completed steps can be reopened; future steps unlock in order.
                </p>
              </div>
              <span className="mt-3 inline-flex w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 sm:mt-0">
                {progress.isLive
                  ? "All stages complete"
                  : `Current: ${progress.currentStep?.title}`}
              </span>
            </div>

            <div className="overflow-x-auto pb-3 max-sm:hidden">
              <div className="relative min-w-[1000px] px-2 pt-1">
                <div className="absolute left-9 right-9 top-8 h-1 overflow-hidden rounded-full bg-slate-200">
                  <motion.div
                    initial={false}
                    animate={{ width: `${progress.connectorPercentage}%` }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="h-full rounded-full bg-black"
                  />
                </div>

                <ol
                  className="relative grid grid-cols-8"
                  aria-label="Partner onboarding stages"
                >
                  {progress.steps.map((step) => {
                    const stateLabel =
                      step.state === "completed"
                        ? "Complete"
                        : step.state === "current"
                          ? step.id === 4 && reviewRejected
                            ? "Changes requested"
                            : step.id === 4
                              ? "In review"
                              : step.id === 5 && videoKycRejected
                                ? "Retry required"
                                : step.id === 5 && videoKycInProgress
                                  ? "In progress"
                                  : step.id === 5 && videoKycPending
                                    ? "Ready"
                                    : step.id === 7 && vehicleReviewRejected
                                      ? "Changes requested"
                                      : step.id === 7 && vehicleReviewPending
                                        ? "In review"
                                        : "Current"
                          : "Locked";

                    return (
                      <li key={step.id} className="px-1 text-center">
                        <StepLink
                          onClick={
                            step.id === 6
                              ? () => setPricingOpen(true)
                              : undefined
                          }
                          route={step.route}
                          state={step.state}
                          className={`group flex w-full flex-col items-center rounded-2xl px-1 py-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black ${
                            (step.route || step.id === 6) &&
                            step.state !== "locked"
                              ? "cursor-pointer"
                              : "cursor-default"
                          }`}
                        >
                          <StepMarker id={step.id} state={step.state} />
                          <span
                            className={`mt-3 text-xs font-bold sm:text-sm ${
                              step.state === "locked"
                                ? "text-slate-400"
                                : "text-slate-900"
                            }`}
                          >
                            {step.title}
                          </span>
                          <span
                            className={`mt-1 text-[10px] font-semibold uppercase tracking-wide ${
                              step.state === "completed"
                                ? "text-emerald-600"
                                : step.state === "current"
                                  ? currentStepNeedsAttention
                                    ? "text-red-600"
                                    : "text-amber-600"
                                  : "text-slate-400"
                            }`}
                          >
                            {stateLabel}
                          </span>
                        </StepLink>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            <div className="relative sm:hidden">
              <div className="absolute bottom-5 left-[21px] top-5 w-0.5 bg-slate-200" />
              <ol className="space-y-3" aria-label="Partner onboarding stages">
                {progress.steps.map((step) => {
                  const stateLabel =
                    step.state === "completed"
                      ? "Complete"
                      : step.state === "current"
                        ? step.id === 4 && reviewRejected
                          ? "Changes requested"
                          : step.id === 4
                            ? "In review"
                            : step.id === 5 && videoKycRejected
                              ? "Retry required"
                              : step.id === 5 && videoKycInProgress
                                ? "In progress"
                                : step.id === 5 && videoKycPending
                                  ? "Ready"
                                  : step.id === 7 && vehicleReviewRejected
                                    ? "Changes requested"
                                    : step.id === 7 && vehicleReviewPending
                                      ? "In review"
                                      : "Current stage"
                        : "Locked";

                  return (
                    <li key={step.id} className="relative">
                      <StepLink
                        onClick={
                          step.id === 6 ? () => setPricingOpen(true) : undefined
                        }
                        route={step.route}
                        state={step.state}
                        className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
                          step.state === "current"
                            ? "border-black bg-slate-50 shadow-sm"
                            : "border-slate-200 bg-white"
                        } ${(step.route || step.id === 6) && step.state !== "locked" ? "active:scale-[0.99]" : ""}`}
                      >
                        <StepMarker id={step.id} state={step.state} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span
                              className={`text-sm font-bold ${step.state === "locked" ? "text-slate-400" : "text-slate-900"}`}
                            >
                              {step.title}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wide ${
                                step.state === "completed"
                                  ? "text-emerald-600"
                                  : step.state === "current"
                                    ? currentStepNeedsAttention
                                      ? "text-red-600"
                                      : "text-amber-600"
                                    : "text-slate-400"
                              }`}
                            >
                              {stateLabel}
                            </span>
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-slate-500">
                            {step.description}
                          </span>
                        </span>
                        {(step.route || step.id === 6) &&
                          step.state !== "locked" && (
                            <ChevronRight
                              size={17}
                              className="shrink-0 text-slate-400"
                            />
                          )}
                      </StepLink>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          <section
            className={`rounded-3xl border p-6 shadow-sm ${
              progress.isLive
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : finalReviewCurrent && vehicleReviewRejected
                  ? "border-red-200 bg-red-50 text-red-950"
                  : videoKycRejected
                    ? "border-red-200 bg-red-50 text-red-950"
                    : videoKycReady || finalReviewCurrent
                      ? "border-amber-200 bg-amber-50 text-amber-950"
                      : reviewReached
                        ? reviewApproved
                          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                          : reviewRejected
                            ? "border-red-200 bg-red-50 text-red-950"
                            : "border-amber-200 bg-amber-50 text-amber-950"
                        : "border-slate-200 bg-white text-slate-950"
            }`}
            aria-live="polite"
          >
            <div className="flex items-start gap-3">
              {progress.isLive ||
              (videoKycApproved && progress.currentStep?.id === 6) ? (
                <BadgeCheck className="mt-0.5 shrink-0" size={22} />
              ) : reviewRejected ||
                videoKycRejected ||
                vehicleReviewRejected ? (
                <TriangleAlert className="mt-0.5 shrink-0" size={22} />
              ) : (
                <Clock3 className="mt-0.5 shrink-0" size={22} />
              )}
              <div className="flex-1">
                <h2 className="font-semibold">
                  {progress.isLive
                    ? "Your partner account is live"
                    : videoKycRejected
                      ? "Video KYC needs another attempt"
                      : videoKycInProgress
                        ? "Video KYC call in progress"
                        : videoKycPending
                          ? "Your Video KYC room is ready"
                          : finalReviewCurrent
                            ? vehicleReviewRejected
                              ? "Your vehicle review needs changes"
                              : "Your vehicle is in final review"
                            : progress.currentStep?.id === 6 && videoKycApproved
                              ? "Your pricing step is ready"
                              : videoKycApproved
                                ? "Video KYC approved"
                                : reviewRejected
                                  ? "Your application needs changes"
                                  : reviewApproved
                                    ? "Initial review approved"
                                    : reviewReached
                                      ? "Your application is under review"
                                      : `${progress.currentStep?.title} is your current step`}
                </h2>
                <p className="mt-1 text-sm leading-6 opacity-75">
                  {vehicleReviewRejected && finalReviewCurrent
                    ? (userData.vehicleReviewRejectionReason ??
                      currentStageNote)
                    : reviewRejected
                      ? (userData.rejectionReason ?? currentStageNote)
                      : currentStageNote}
                </p>
                {reviewRejected && (
                  <Link
                    href="/partner/onboarding/vehicle"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-red-950 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Update application
                    <ChevronRight size={16} />
                  </Link>
                )}
                {!reviewRejected &&
                  progress.currentStep?.id === 5 &&
                  (videoKycReady || videoKycRejected) && (
                    <Link
                      href="/video-kyc"
                      className={`mt-4 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white ${
                        videoKycRejected ? "bg-red-950" : "bg-amber-950"
                      }`}
                    >
                      {videoKycRejected
                        ? "Review KYC feedback"
                        : videoKycInProgress
                          ? "Rejoin verification"
                          : "Join verification"}
                      <ChevronRight size={16} />
                    </Link>
                  )}
                {progress.currentStep?.id === 6 && videoKycApproved && (
                  <button
                    type="button"
                    onClick={() => setPricingOpen(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900 cursor-pointer"
                  >
                    Set vehicle pricing
                    <ChevronRight size={16} />
                  </button>
                )}
                {finalReviewCurrent && vehicleReviewRejected && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPricingOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-red-950 px-4 py-2 text-sm font-semibold text-white"
                    >
                      Adjust pricing & resubmit
                      <ChevronRight size={16} />
                    </button>
                    <Link
                      href="/partner/onboarding/vehicle"
                      className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-950"
                    >
                      Update vehicle details
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
      <PricingForm open={pricingOpen} onClose={() => setPricingOpen(false)} />
    </>
  );
}
