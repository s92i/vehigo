"use client";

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

type Step = {
  id: number;
  route?: string;
  title: string;
};

const STEPS: Step[] = [
  { id: 1, title: "Vehicle", route: "/partner/onboarding/vehicle" },
  { id: 2, title: "Documents", route: "/partner/onboarding/documents" },
  { id: 3, title: "Payout", route: "/partner/onboarding/bank" },
  { id: 4, title: "Review" },
];

export default function PartnerDashboard() {
  const userData = useAppSelector((state) => state.user.userData);

  if (!userData) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 text-slate-500">
        <div className="flex items-center gap-3 text-sm font-medium" role="status">
          <LoaderCircle className="animate-spin" size={20} />
          Loading your partner account…
        </div>
      </main>
    );
  }

  const completedFormSteps = Math.min(3, userData.partnerOnboardingSteps);
  const reviewReached = completedFormSteps === 3;
  const applicationApproved = userData.partnerStatus === "approved";
  const progressPercentage = applicationApproved
    ? 100
    : (completedFormSteps / (STEPS.length - 1)) * 100;

  return (
    <main className="min-h-screen bg-slate-100 px-4 pb-20 pt-28">
      <div className="mx-auto max-w-6xl space-y-8">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
            Partner centre
          </p>
          <h1 className="mt-2 text-4xl font-bold">Your application</h1>
          <p className="mt-3 text-slate-600">
            Complete the three setup steps, then follow your review here.
          </p>
        </header>

        {reviewReached && (
          <section
            className={`rounded-3xl border p-6 shadow-sm ${
              applicationApproved
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : userData.partnerStatus === "rejected"
                  ? "border-red-200 bg-red-50 text-red-950"
                  : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
            aria-live="polite"
          >
            <div className="flex items-start gap-3">
              {applicationApproved ? (
                <BadgeCheck className="mt-0.5 shrink-0" size={22} />
              ) : userData.partnerStatus === "rejected" ? (
                <TriangleAlert className="mt-0.5 shrink-0" size={22} />
              ) : (
                <Clock3 className="mt-0.5 shrink-0" size={22} />
              )}
              <div className="flex-1">
                <h2 className="font-semibold">
                  {applicationApproved
                    ? "Your partner account is approved"
                    : userData.partnerStatus === "rejected"
                      ? "Your application needs changes"
                      : "Your application is under review"}
                </h2>
                <p className="mt-1 text-sm opacity-75">
                  {applicationApproved
                    ? "Verification is complete. Your partner account is ready."
                    : userData.partnerStatus === "rejected"
                      ? userData.rejectionReason ??
                        "Review the application and submit your changes."
                      : "We’ll update this page after an administrator completes the review."}
                </p>
                {userData.partnerStatus === "rejected" && (
                  <Link
                    href="/partner/onboarding/vehicle"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-red-950 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Update application
                    <ChevronRight size={16} />
                  </Link>
                )}
              </div>
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
          <div className="relative hidden sm:block">
            <div className="absolute left-0 right-0 top-7 h-1 rounded-full bg-slate-200" />
            <motion.div
              animate={{ width: `${progressPercentage}%` }}
              transition={{ duration: 0.5 }}
              className="absolute left-0 top-7 h-1 rounded-full bg-black"
            />
            <ol className="relative flex justify-between">
              {STEPS.map((step) => {
                const completed =
                  step.id <= completedFormSteps ||
                  (step.id === 4 && applicationApproved);
                const active =
                  !completed &&
                  ((step.id === completedFormSteps + 1 && step.id < 4) ||
                    (step.id === 4 && reviewReached));
                const locked = !completed && !active;
                const content = (
                  <>
                    <span
                      className={`flex h-14 w-14 items-center justify-center rounded-full border-2 transition ${
                        completed
                          ? "border-black bg-black text-white"
                          : active
                            ? "border-black bg-white text-black"
                            : "border-slate-300 bg-white text-slate-400"
                      }`}
                    >
                      {completed ? <Check size={20} /> : locked ? <Lock size={19} /> : step.id}
                    </span>
                    <span className="mt-3 text-sm font-semibold">{step.title}</span>
                  </>
                );

                return (
                  <li key={step.id} className="z-10 flex min-w-24 justify-center">
                    {step.route && !locked ? (
                      <Link
                        href={step.route}
                        className="flex flex-col items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex flex-col items-center">{content}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          <ol className="space-y-3 sm:hidden">
            {STEPS.map((step) => {
              const completed =
                step.id <= completedFormSteps ||
                (step.id === 4 && applicationApproved);
              const active =
                !completed &&
                ((step.id === completedFormSteps + 1 && step.id < 4) ||
                  (step.id === 4 && reviewReached));
              const locked = !completed && !active;
              const row = (
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-full ${
                      completed
                        ? "bg-black text-white"
                        : active
                          ? "border-2 border-black"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {completed ? <Check size={17} /> : locked ? <Lock size={16} /> : step.id}
                  </span>
                  <span className="flex-1 text-sm font-semibold">{step.title}</span>
                  {step.route && !locked && <ChevronRight size={17} />}
                </div>
              );

              return (
                <li key={step.id}>
                  {step.route && !locked ? (
                    <Link href={step.route} className="block rounded-2xl border border-slate-200 p-3">
                      {row}
                    </Link>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 p-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </main>
  );
}
