"use client";

import { ArrowLeft, Check } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

const STEP_LABELS = ["Vehicle", "Documents", "Payout"];

type OnboardingShellProps = {
  backHref: string;
  children: ReactNode;
  description: string;
  step: 1 | 2 | 3;
  title: string;
};

export default function OnboardingShell({
  backHref,
  children,
  description,
  step,
  title,
}: OnboardingShellProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <motion.section
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_25px_70px_rgba(15,23,42,0.12)] sm:p-8"
        aria-labelledby="onboarding-title"
      >
        <header>
          <div className="relative text-center">
            <Link
              href={backHref}
              className="absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
              aria-label="Go to the previous step"
            >
              <ArrowLeft size={18} />
            </Link>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Step {step} of {STEP_LABELS.length}
            </p>
            <h1 id="onboarding-title" className="mt-2 text-2xl font-bold">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-500">{description}</p>
          </div>

          <ol className="mt-7 grid grid-cols-3 gap-2" aria-label="Onboarding progress">
            {STEP_LABELS.map((label, index) => {
              const stepNumber = index + 1;
              const complete = stepNumber < step;
              const active = stepNumber === step;

              return (
                <li
                  key={label}
                  className={`rounded-xl border px-2 py-2 text-center text-xs font-semibold ${
                    active
                      ? "border-black bg-black text-white"
                      : complete
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 text-slate-400"
                  }`}
                  aria-current={active ? "step" : undefined}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    {complete && <Check size={13} aria-hidden="true" />}
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </header>

        <div className="mt-8">{children}</div>
      </motion.section>
    </main>
  );
}
