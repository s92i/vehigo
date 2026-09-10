"use client";

import DocPreview from "@/features/admin/components/DocPreview";
import type {
  VehicleReviewActionResponse,
  VehicleReviewResponse,
} from "@/features/admin/vehicle-review/types";
import axios from "axios";
import {
  ArrowLeft,
  CalendarClock,
  Car,
  CheckCircle2,
  DollarSign,
  FileCheck2,
  LoaderCircle,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type ReviewAction = "approve" | "reject";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 2,
  style: "currency",
});

function StatusBadge({
  status,
}: {
  status: VehicleReviewResponse["vehicle"]["status"];
}) {
  const config = {
    approved: {
      icon: CheckCircle2,
      label: "Approved & live",
      style: "bg-emerald-100 text-emerald-800",
    },
    pending: {
      icon: CalendarClock,
      label: "Awaiting review",
      style: "bg-amber-100 text-amber-800",
    },
    rejected: {
      icon: XCircle,
      label: "Changes requested",
      style: "bg-red-100 text-red-800",
    },
  }[status];
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${config.style}`}
    >
      <Icon size={15} />
      <span className="max-sm:hidden">{config.label}</span>
    </span>
  );
}

function DecisionModal({
  action,
  error,
  onClose,
  onConfirm,
  onReasonChange,
  reason,
  submitting,
}: {
  action: ReviewAction | null;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
  onReasonChange: (reason: string) => void;
  reason: string;
  submitting: boolean;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {action && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submitting) {
              onClose();
            }
          }}
        >
          <motion.section
            initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.97, y: 16 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md rounded-[1.75rem] bg-white p-6 shadow-2xl sm:p-7"
            role="dialog"
            aria-modal="true"
            aria-labelledby="vehicle-decision-title"
            aria-busy={submitting}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                  Final vehicle review
                </p>
                <h2
                  id="vehicle-decision-title"
                  className="mt-2 text-xl font-bold"
                >
                  {action === "approve"
                    ? "Publish this vehicle?"
                    : "Request partner changes"}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 disabled:opacity-40"
                aria-label="Close review decision"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mt-3 text-sm leading-6 text-slate-500">
              {action === "approve"
                ? "Approval completes onboarding, activates the vehicle, and makes it available for bookings."
                : "Give the partner a concise, actionable reason. They can update their pricing or vehicle details and resubmit."}
            </p>

            {action === "reject" && (
              <div className="mt-5">
                <label
                  htmlFor="vehicle-rejection-reason"
                  className="text-sm font-semibold"
                >
                  What needs to change?
                </label>
                <textarea
                  id="vehicle-rejection-reason"
                  value={reason}
                  onChange={(event) => onReasonChange(event.target.value)}
                  maxLength={500}
                  rows={4}
                  disabled={submitting}
                  autoFocus
                  placeholder="Example: The per-kilometre rate does not match the submitted vehicle category."
                  className="mt-2 w-full resize-none rounded-2xl border border-slate-200 p-4 text-sm outline-none transition focus:border-slate-500 focus:ring-4 focus:ring-black/[0.05] disabled:bg-slate-100"
                />
                <p className="mt-1 text-right text-xs text-slate-400">
                  {reason.length}/500
                </p>
              </div>
            )}

            {error && (
              <p
                className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                role="alert"
              >
                {error}
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="h-12 rounded-2xl border border-slate-200 font-semibold transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={submitting || (action === "reject" && !reason.trim())}
                className={`flex h-12 items-center justify-center gap-2 rounded-2xl font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  action === "approve"
                    ? "bg-black hover:bg-slate-800"
                    : "bg-red-600 hover:bg-red-500"
                }`}
              >
                {submitting && (
                  <LoaderCircle size={17} className="animate-spin" />
                )}
                {submitting
                  ? action === "approve"
                    ? "Publishing…"
                    : "Sending…"
                  : action === "approve"
                    ? "Approve & publish"
                    : "Request changes"}
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function VehicleReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [review, setReview] = useState<VehicleReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    axios
      .get<VehicleReviewResponse>(
        `/api/admin/reviews/vehicle/${encodeURIComponent(id)}`,
        { signal: controller.signal },
      )
      .then(({ data }) => setReview(data))
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) {
          const message = axios.isAxiosError<{ message?: string }>(requestError)
            ? requestError.response?.data?.message
            : undefined;
          setError(message ?? "Unable to load this vehicle review.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!decision) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        setDecision(null);
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [decision, submitting]);

  const exampleFare = useMemo(() => {
    if (!review) {
      return 0;
    }

    const { baseFare, pricePerKm, waitingCharge } = review.vehicle.pricing;
    return baseFare + pricePerKm * 8 + waitingCharge * 5;
  }, [review]);

  const openDecision = (action: ReviewAction) => {
    setActionError(null);
    setReason("");
    setDecision(action);
  };

  const submitDecision = async () => {
    if (!decision) {
      return;
    }

    setSubmitting(true);
    setActionError(null);

    try {
      const { data } = await axios.post<VehicleReviewActionResponse>(
        `/api/admin/reviews/vehicle/${encodeURIComponent(id)}/${decision}`,
        decision === "reject" ? { reason: reason.trim() } : undefined,
      );

      setReview((currentReview) =>
        currentReview
          ? {
              ...currentReview,
              vehicle: {
                ...currentReview.vehicle,
                rejectionReason: data.rejectionReason,
                status: data.status,
              },
            }
          : currentReview,
      );
      setDecision(null);
      setReason("");
    } catch (requestError: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(requestError)
        ? requestError.response?.data?.message
        : undefined;
      setActionError(message ?? `Unable to ${decision} this vehicle.`);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100">
        <div
          className="flex items-center gap-3 text-sm font-medium text-slate-500"
          role="status"
        >
          <LoaderCircle size={20} className="animate-spin" />
          Loading vehicle review…
        </div>
      </main>
    );
  }

  if (error || !review) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
        <div className="max-w-sm text-center">
          <XCircle className="mx-auto text-red-500" size={34} />
          <h1 className="mt-4 text-xl font-bold">Review unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {error ?? "This vehicle review could not be found."}
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="mt-5 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white"
          >
            Back to dashboard
          </button>
        </div>
      </main>
    );
  }

  const { partner, registrationCertificate, vehicle } = review;

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#fff7d6,_transparent_32%),linear-gradient(135deg,#f8fafc,#e9eef5)] text-slate-950">
      <header className="sticky top-0 z-30 border-b border-white/60 bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white transition hover:bg-slate-100"
            aria-label="Back to admin dashboard"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{partner.name}</p>
            <p className="truncate text-xs text-slate-500">{partner.email}</p>
          </div>
          <StatusBadge status={vehicle.status} />
        </div>
      </header>

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10"
      >
        <section className="overflow-hidden rounded-[2rem] bg-[#101211] text-white shadow-[0_30px_80px_rgba(15,23,42,0.18)]">
          <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
            <div className="relative overflow-hidden p-6 sm:p-9 lg:p-11">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-amber-300/20 blur-3xl" />
              <div className="relative">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-xs text-white/70">
                  <Car size={14} /> Final onboarding checkpoint
                </span>
                <h1 className="mt-6 text-3xl font-black tracking-tight sm:text-4xl">
                  {vehicle.model}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/55">
                  <span className="capitalize">{vehicle.type}</span>
                  <span aria-hidden="true">•</span>
                  <span className="font-mono tracking-wider">
                    {vehicle.number}
                  </span>
                </div>
                <p className="mt-7 max-w-xl text-sm leading-6 text-white/55">
                  Confirm the registered vehicle, supporting certificate, and
                  partner fare before publishing it to customers.
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 bg-white/[0.06] p-6 sm:p-9 lg:border-l lg:border-t-0 lg:p-11">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-200/80">
                8 km example trip
              </p>
              <p className="mt-3 text-4xl font-black tabular-nums">
                {currencyFormatter.format(exampleFare)}
              </p>
              <p className="mt-2 text-xs text-white/45">
                Includes five minutes of waiting
              </p>
              <div className="mt-7 grid grid-cols-3 gap-2">
                {[
                  ["Base", vehicle.pricing.baseFare],
                  ["Per km", vehicle.pricing.pricePerKm],
                  ["Wait/min", vehicle.pricing.waitingCharge],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-2xl border border-white/10 bg-black/20 p-3"
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                      {label}
                    </p>
                    <p className="mt-1 text-sm font-bold tabular-nums">
                      {currencyFormatter.format(Number(value))}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <section className="rounded-[2rem] border border-white bg-white/90 p-6 shadow-xl shadow-slate-900/[0.06] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-white">
                <DollarSign size={21} />
              </span>
              <div>
                <h2 className="font-bold">Submitted pricing</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Review each component before approval
                </p>
              </div>
            </div>

            <dl className="mt-6 divide-y divide-slate-100">
              {[
                ["Minimum base fare", vehicle.pricing.baseFare],
                ["Distance rate / kilometre", vehicle.pricing.pricePerKm],
                ["Waiting charge / minute", vehicle.pricing.waitingCharge],
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <dt className="text-sm text-slate-500">{label}</dt>
                  <dd className="font-bold tabular-nums">
                    {currencyFormatter.format(Number(value))}
                  </dd>
                </div>
              ))}
            </dl>

            {vehicle.pricing.configuredAt && (
              <p className="mt-6 flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
                <CalendarClock size={15} />
                Submitted{" "}
                {new Date(vehicle.pricing.configuredAt).toLocaleString(
                  "en-US",
                  { dateStyle: "medium", timeStyle: "short" },
                )}
              </p>
            )}
          </section>

          <section className="rounded-[2rem] border border-white bg-white/90 p-6 shadow-xl shadow-slate-900/[0.06] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-800">
                <FileCheck2 size={21} />
              </span>
              <div>
                <h2 className="font-bold">Registration evidence</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Match it to {vehicle.number}
                </p>
              </div>
            </div>
            <div className="mt-6">
              <DocPreview
                document={registrationCertificate}
                label="Registration Certificate"
              />
            </div>
          </section>
        </div>

        {vehicle.rejectionReason && (
          <section className="mt-6 rounded-[2rem] border border-red-200 bg-red-50 p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <XCircle className="mt-0.5 shrink-0 text-red-600" size={21} />
              <div>
                <h2 className="font-bold text-red-950">Changes requested</h2>
                <p className="mt-2 text-sm leading-6 text-red-800">
                  {vehicle.rejectionReason}
                </p>
              </div>
            </div>
          </section>
        )}

        {vehicle.status === "pending" && (
          <section className="mt-6 rounded-[2rem] bg-white p-5 shadow-xl shadow-slate-900/[0.07] sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-7">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 shrink-0" size={23} />
              <div>
                <h2 className="font-bold">Ready for your decision</h2>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  Approval publishes the vehicle. A change request returns clear
                  feedback to the partner.
                </p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-0 sm:w-auto sm:min-w-[330px]">
              <button
                type="button"
                onClick={() => openDecision("reject")}
                className="h-12 rounded-2xl border border-slate-200 px-4 text-sm font-semibold transition hover:bg-slate-50"
              >
                Request changes
              </button>
              <button
                type="button"
                onClick={() => openDecision("approve")}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-black px-4 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <CheckCircle2 size={17} /> Approve & publish
              </button>
            </div>
          </section>
        )}
      </motion.div>

      <DecisionModal
        action={decision}
        error={actionError}
        onClose={() => {
          if (!submitting) {
            setDecision(null);
            setActionError(null);
          }
        }}
        onConfirm={() => void submitDecision()}
        onReasonChange={setReason}
        reason={reason}
        submitting={submitting}
      />
    </main>
  );
}
