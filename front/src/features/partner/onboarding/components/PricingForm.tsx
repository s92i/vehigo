"use client";

import { useAppDispatch } from "@/redux/store";
import {
  setPartnerOnboardingStep,
  setVehicleReviewState,
} from "@/redux/userSlice";
import axios from "axios";
import {
  BadgeDollarSign,
  Bike,
  Car,
  Check,
  CircleDashed,
  CircleGauge,
  Package,
  Route,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "../api-error";
import type {
  PricingDetailsResponse,
  PricingFormValues,
  PricingSubmissionResponse,
} from "../types";
import {
  isBaseFareValid,
  isPricePerKmValid,
  isWaitingChargeValid,
  PRICING_LIMITS,
  type VehicleType,
} from "../validation";

type PricingPreset = PricingFormValues & {
  description: string;
  label: string;
};

const VEHICLE_ICONS: Record<VehicleType, LucideIcon> = {
  auto: CircleGauge,
  bike: Bike,
  car: Car,
  loading: Package,
  truck: Truck,
};

const BALANCED_PRICING: Record<VehicleType, PricingFormValues> = {
  auto: { baseFare: "50", pricePerKm: "14", waitingCharge: "1" },
  bike: { baseFare: "40", pricePerKm: "12", waitingCharge: "1" },
  car: { baseFare: "80", pricePerKm: "18", waitingCharge: "2" },
  loading: { baseFare: "120", pricePerKm: "24", waitingCharge: "2" },
  truck: { baseFare: "250", pricePerKm: "38", waitingCharge: "4" },
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 2,
  style: "currency",
});

const EMPTY_VALUES: PricingFormValues = {
  baseFare: "",
  pricePerKm: "",
  waitingCharge: "",
};

const toNumber = (value: string) =>
  value.trim() === "" ? Number.NaN : Number(value);

const toInputValue = (value: number | null) =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : "";

const getPresets = (type: VehicleType): PricingPreset[] => {
  const balanced = BALANCED_PRICING[type];

  return [
    {
      ...balanced,
      description: "Competitive everyday pricing",
      label: "Balanced",
    },
    {
      baseFare: String(Math.round(Number(balanced.baseFare) * 1.25)),
      description: "Stronger pricing for busy periods",
      label: "High demand",
      pricePerKm: String(Math.round(Number(balanced.pricePerKm) * 1.2)),
      waitingCharge: String(
        Math.max(1, Math.round(Number(balanced.waitingCharge) * 1.5)),
      ),
    },
  ];
};

function PricingField({
  description,
  id,
  label,
  max,
  min,
  onChange,
  suffix,
  valid,
  value,
}: {
  description: string;
  id: keyof PricingFormValues;
  label: string;
  max: number;
  min: number;
  onChange: (value: string) => void;
  suffix?: string;
  valid: boolean;
  value: string;
}) {
  const showInvalid = value !== "" && !valid;

  return (
    <div>
      <label
        htmlFor={`pricing-${id}`}
        className="text-sm font-semibold text-slate-900"
      >
        {label}
      </label>
      <div
        className={`mt-2 flex h-13 items-center rounded-2xl border bg-white shadow-sm transition focus-within:ring-4 focus-within:ring-black/[0.05] ${
          showInvalid
            ? "border-red-400"
            : "border-slate-200 focus-within:border-slate-500"
        }`}
      >
        <span className="pl-4 text-sm font-bold text-slate-400">$</span>
        <input
          id={`pricing-${id}`}
          name={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step="0.01"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 bg-transparent px-2 py-3 text-base font-bold tabular-nums outline-none"
          aria-invalid={showInvalid}
          aria-describedby={`pricing-${id}-help`}
        />
        {suffix && (
          <span className="pr-4 text-[11px] font-medium text-slate-400">
            {suffix}
          </span>
        )}
      </div>
      <p
        id={`pricing-${id}-help`}
        className={`mt-1.5 text-[11px] leading-4 ${showInvalid ? "text-red-600" : "text-slate-500"}`}
      >
        {showInvalid ? `Enter an amount from $${min} to $${max}.` : description}
      </p>
    </div>
  );
}

export default function PricingForm({
  onClose,
  open,
}: {
  onClose: () => void;
  open: boolean;
}) {
  const dispatch = useAppDispatch();
  const reduceMotion = useReducedMotion();
  const [details, setDetails] = useState<PricingDetailsResponse | null>(null);
  const [values, setValues] = useState<PricingFormValues>(EMPTY_VALUES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submissionState, setSubmissionState] = useState<
    "editing" | "saving" | "saved"
  >("editing");
  const [savedReviewStatus, setSavedReviewStatus] = useState<
    "approved" | "pending"
  >("pending");

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const resetFrame = window.requestAnimationFrame(() => {
      setDetails(null);
      setLoading(true);
      setError("");
      setSubmissionState("editing");
    });

    axios
      .get<PricingDetailsResponse>("/api/partner/onboarding/pricing", {
        signal: controller.signal,
      })
      .then(({ data }) => {
        setDetails(data);
        setValues({
          baseFare: toInputValue(data.pricing.baseFare),
          pricePerKm: toInputValue(data.pricing.pricePerKm),
          waitingCharge: toInputValue(data.pricing.waitingCharge),
        });
      })
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) {
          setError(
            getApiErrorMessage(requestError, "Unable to load vehicle pricing."),
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      window.cancelAnimationFrame(resetFrame);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && submissionState === "editing") {
        onClose();
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose, open, submissionState]);

  const presets = useMemo(
    () => (details ? getPresets(details.vehicle.type) : []),
    [details],
  );
  const baseFare = toNumber(values.baseFare);
  const pricePerKm = toNumber(values.pricePerKm);
  const waitingCharge = toNumber(values.waitingCharge);
  const baseFareValid = isBaseFareValid(baseFare);
  const pricePerKmValid = isPricePerKmValid(pricePerKm);
  const waitingChargeValid = isWaitingChargeValid(waitingCharge);
  const canSubmit = baseFareValid && pricePerKmValid && waitingChargeValid;
  const sampleFare = canSubmit
    ? baseFare + pricePerKm * 8 + waitingCharge * 5
    : 0;

  const updateValue = (field: keyof PricingFormValues, value: string) => {
    setError("");
    setValues((currentValues) => ({ ...currentValues, [field]: value }));
  };

  const applyPreset = (preset: PricingPreset) => {
    setError("");
    setValues({
      baseFare: preset.baseFare,
      pricePerKm: preset.pricePerKm,
      waitingCharge: preset.waitingCharge,
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) {
      setError("Check each fare amount before submitting your pricing.");
      return;
    }

    setError("");
    setSubmissionState("saving");

    try {
      const { data } = await axios.post<PricingSubmissionResponse>(
        "/api/partner/onboarding/pricing",
        { baseFare, pricePerKm, waitingCharge },
      );

      dispatch(setPartnerOnboardingStep(data.partnerOnboardingSteps));
      dispatch(
        setVehicleReviewState({
          rejectionReason: data.vehicleReview.rejectionReason,
          status: data.vehicleReview.status,
        }),
      );
      setSavedReviewStatus(data.vehicleReview.status);
      setSubmissionState("saved");

      window.setTimeout(onClose, reduceMotion ? 350 : 1100);
    } catch (requestError: unknown) {
      setError(
        getApiErrorMessage(requestError, "Unable to save your pricing."),
      );
      setSubmissionState("editing");
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 p-0 backdrop-blur-md sm:items-center sm:p-5"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              submissionState === "editing"
            ) {
              onClose();
            }
          }}
        >
          <motion.section
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.97, y: 18 }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="relative max-h-[94dvh] w-full max-w-5xl overflow-y-auto rounded-t-[2rem] bg-[#f6f3ec] shadow-2xl sm:rounded-[2rem]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pricing-modal-title"
            aria-busy={loading || submissionState === "saving"}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={submissionState !== "editing"}
              className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white/90 text-slate-600 shadow-sm backdrop-blur transition hover:bg-white disabled:opacity-40 sm:right-5 sm:top-5"
              aria-label="Close pricing"
            >
              <X size={18} />
            </button>

            {loading ? (
              <div className="grid min-h-[560px] place-items-center px-6">
                <div
                  className="flex items-center gap-3 text-sm font-medium text-slate-500"
                  role="status"
                >
                  <CircleDashed size={20} className="animate-spin" />
                  Preparing your pricing…
                </div>
              </div>
            ) : !details ? (
              <div className="grid min-h-[420px] place-items-center px-6 text-center">
                <div className="max-w-sm">
                  <XCircle className="mx-auto text-red-500" size={32} />
                  <h2 className="mt-4 text-xl font-bold">
                    Pricing unavailable
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {error || "Your vehicle pricing could not be loaded."}
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-5 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white"
                  >
                    Return to onboarding
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid lg:grid-cols-[0.78fr_1.22fr]">
                <section className="relative overflow-hidden bg-[#101211] p-6 pb-7 text-white sm:p-8 lg:min-h-[650px] lg:p-9">
                  <div className="pointer-events-none absolute -right-24 -top-20 h-72 w-72 rounded-full bg-amber-300/20 blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-20 -left-24 h-72 w-72 rounded-full bg-emerald-300/15 blur-3xl" />
                  <div className="relative flex h-full flex-col">
                    <div className="pr-10">
                      <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs text-white/70">
                        <Sparkles size={14} className="text-amber-300" />
                        Step 6 of 8 · Pricing
                      </span>
                      <h1
                        id="pricing-modal-title"
                        className="mt-5 text-2xl font-bold leading-tight sm:text-3xl"
                      >
                        Set a fare that works for every journey.
                      </h1>
                      <p className="mt-3 text-sm leading-6 text-white/50">
                        A quick, guided step before your vehicle enters final
                        admin review.
                      </p>
                    </div>

                    <div className="mt-6 rounded-[1.5rem] border border-white/10 bg-white/[0.07] p-4">
                      <div className="flex items-center gap-3">
                        {(() => {
                          const VehicleIcon =
                            VEHICLE_ICONS[details.vehicle.type];
                          return (
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-black">
                              <VehicleIcon size={23} />
                            </span>
                          );
                        })()}
                        <div className="min-w-0">
                          <p className="truncate font-bold">
                            {details.vehicle.model}
                          </p>
                          <p className="mt-1 truncate text-xs text-white/45">
                            <span className="capitalize">
                              {details.vehicle.type}
                            </span>
                            {` · ${details.vehicle.number}`}
                          </p>
                        </div>
                      </div>
                    </div>

                    {details.vehicleReview.status === "rejected" &&
                      details.vehicleReview.rejectionReason && (
                        <div className="mt-4 rounded-[1.5rem] border border-red-300/20 bg-red-400/10 p-4">
                          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-red-200">
                            <XCircle size={15} /> Changes requested
                          </p>
                          <p className="mt-2 text-sm leading-5 text-red-50/75">
                            {details.vehicleReview.rejectionReason}
                          </p>
                        </div>
                      )}

                    <div className="mt-5 rounded-[1.5rem] bg-[#f7d66c] p-4 text-slate-950 lg:mt-auto">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.13em] text-black/55">
                            <Route size={14} /> Example trip
                          </p>
                          <p className="mt-1.5 text-xs font-medium text-black/55">
                            8 km + 5 min waiting
                          </p>
                        </div>
                        <motion.p
                          key={canSubmit ? sampleFare.toFixed(2) : "empty"}
                          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="text-xl font-black tabular-nums sm:text-2xl"
                          aria-live="polite"
                        >
                          {canSubmit
                            ? currencyFormatter.format(sampleFare)
                            : "—"}
                        </motion.p>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="p-5 sm:p-8 lg:p-10">
                  <div className="flex items-start gap-3 pr-12">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black text-white">
                      <BadgeDollarSign size={20} />
                    </span>
                    <div>
                      <h2 className="text-xl font-bold">
                        Your vehicle pricing
                      </h2>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Use a suggestion or enter your own fare.
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 grid gap-2 sm:grid-cols-2">
                    {presets.map((preset) => {
                      const active =
                        values.baseFare === preset.baseFare &&
                        values.pricePerKm === preset.pricePerKm &&
                        values.waitingCharge === preset.waitingCharge;

                      return (
                        <motion.button
                          key={preset.label}
                          type="button"
                          whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                          onClick={() => applyPreset(preset)}
                          disabled={submissionState !== "editing"}
                          className={`rounded-2xl border p-3 text-left transition disabled:cursor-wait ${
                            active
                              ? "border-black bg-black text-white"
                              : "border-slate-200 bg-white hover:border-slate-400"
                          }`}
                          aria-pressed={active}
                        >
                          <span className="flex items-center justify-between gap-2 text-sm font-bold">
                            {preset.label}
                            {active && <Check size={15} />}
                          </span>
                          <span
                            className={`mt-1 block text-[11px] ${active ? "text-white/55" : "text-slate-500"}`}
                          >
                            {preset.description}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>

                  <form onSubmit={handleSubmit} noValidate className="mt-6">
                    <fieldset
                      disabled={submissionState !== "editing"}
                      className="space-y-4"
                    >
                      <PricingField
                        id="baseFare"
                        label="Base fare"
                        description="Minimum amount for accepting a trip."
                        min={PRICING_LIMITS.baseFare.min}
                        max={PRICING_LIMITS.baseFare.max}
                        value={values.baseFare}
                        valid={baseFareValid}
                        onChange={(value) => updateValue("baseFare", value)}
                      />
                      <div className="grid gap-4 sm:grid-cols-2">
                        <PricingField
                          id="pricePerKm"
                          label="Distance rate"
                          description="Added for each kilometre travelled."
                          min={PRICING_LIMITS.pricePerKm.min}
                          max={PRICING_LIMITS.pricePerKm.max}
                          value={values.pricePerKm}
                          valid={pricePerKmValid}
                          onChange={(value) => updateValue("pricePerKm", value)}
                          suffix="per km"
                        />
                        <PricingField
                          id="waitingCharge"
                          label="Waiting charge"
                          description="Use zero if waiting is free."
                          min={PRICING_LIMITS.waitingCharge.min}
                          max={PRICING_LIMITS.waitingCharge.max}
                          value={values.waitingCharge}
                          valid={waitingChargeValid}
                          onChange={(value) =>
                            updateValue("waitingCharge", value)
                          }
                          suffix="per min"
                        />
                      </div>
                    </fieldset>

                    {error && (
                      <p
                        className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                        role="alert"
                      >
                        {error}
                      </p>
                    )}

                    <div className="mt-5 flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-950">
                      <ShieldCheck size={18} className="mt-0.5 shrink-0" />
                      <p className="text-[11px] leading-5">
                        {details.vehicleReview.status === "approved"
                          ? "Saving a changed fare pauses the listing and sends it through vehicle review again."
                          : "Submitting sends your vehicle and pricing to the admin’s final review queue."}
                      </p>
                    </div>

                    <motion.button
                      type="submit"
                      whileTap={
                        canSubmit &&
                        submissionState === "editing" &&
                        !reduceMotion
                          ? { scale: 0.99 }
                          : undefined
                      }
                      disabled={!canSubmit || submissionState !== "editing"}
                      className="mt-5 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-black px-5 text-sm font-semibold text-white shadow-[0_12px_30px_rgba(0,0,0,0.16)] transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                    >
                      {submissionState === "saving" ? (
                        <>
                          <CircleDashed size={18} className="animate-spin" />
                          Submitting…
                        </>
                      ) : (
                        <>
                          Submit pricing for review
                          <BadgeDollarSign size={18} />
                        </>
                      )}
                    </motion.button>
                  </form>
                </section>
              </div>
            )}

            <AnimatePresence>
              {submissionState === "saved" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-30 grid place-items-center bg-black/55 p-5 backdrop-blur-md"
                  role="status"
                  aria-live="polite"
                >
                  <motion.div
                    initial={
                      reduceMotion ? false : { opacity: 0, scale: 0.9, y: 16 }
                    }
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    className="w-full max-w-sm rounded-[2rem] bg-white p-8 text-center shadow-2xl"
                  >
                    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white">
                      <Check size={30} strokeWidth={2.8} />
                    </span>
                    <h2 className="mt-5 text-2xl font-bold">
                      {savedReviewStatus === "pending"
                        ? "Sent for review"
                        : "Pricing confirmed"}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      {savedReviewStatus === "pending"
                        ? "Your pricing is saved and the admin vehicle team has been notified."
                        : "Your saved pricing is unchanged and your vehicle remains live."}
                    </p>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
