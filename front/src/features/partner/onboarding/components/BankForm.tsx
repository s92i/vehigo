"use client";

import { useAppDispatch } from "@/redux/store";
import {
  setPartnerOnboardingStep,
  setPartnerReviewState,
} from "@/redux/userSlice";
import axios from "axios";
import {
  BadgeCheck,
  CircleDashed,
  CreditCard,
  Landmark,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { getApiErrorMessage } from "../api-error";
import type { BankFormValues, BankSubmissionResponse } from "../types";
import {
  isAccountHolderValid,
  isBankAccountValid,
  isMobileNumberValid,
  isSwiftBicValid,
  normalizeBankAccount,
  normalizeMobileNumber,
  normalizeSwiftBic,
} from "../validation";

type FieldProps = {
  children: React.ReactNode;
  error?: string;
  htmlFor: string;
  label: string;
};

function Field({ children, error, htmlFor, label }: FieldProps) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function BankForm({
  initialValues,
}: {
  initialValues: BankFormValues;
}) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [accountHolder, setAccountHolder] = useState(initialValues.accountHolder);
  const [accountNumber, setAccountNumber] = useState(initialValues.accountNumber);
  const [swiftBic, setSwiftBic] = useState(initialValues.swiftBic);
  const [mobileNumber, setMobileNumber] = useState(initialValues.mobileNumber);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const nameValid = isAccountHolderValid(accountHolder);
  const accountValid = isBankAccountValid(accountNumber);
  const swiftValid = isSwiftBicValid(swiftBic);
  const mobileValid = isMobileNumberValid(mobileNumber);
  const canSubmit = nameValid && accountValid && swiftValid && mobileValid;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) {
      setError("Check the payout details and try again.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data } = await axios.post<BankSubmissionResponse>(
        "/api/partner/onboarding/bank",
        {
          accountHolder: accountHolder.trim(),
          accountNumber: normalizeBankAccount(accountNumber),
          swiftBic: normalizeSwiftBic(swiftBic),
          mobileNumber: normalizeMobileNumber(mobileNumber),
        },
      );

      dispatch(setPartnerOnboardingStep(data.partnerOnboardingSteps));
      dispatch(
        setPartnerReviewState({
          partnerStatus: data.partnerStatus,
          rejectionReason: data.rejectionReason,
        }),
      );
      router.replace("/");
      router.refresh();
    } catch (requestError: unknown) {
      setError(getApiErrorMessage(requestError, "Unable to save payout details."));
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-slate-300 px-11 py-3 text-sm outline-none transition focus:ring-2 focus:ring-black/10";

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="space-y-5">
        <Field
          htmlFor="account-holder"
          label="Account holder name"
          error={accountHolder && !nameValid ? "Enter 3 to 100 characters." : undefined}
        >
          <div className="relative mt-2">
            <BadgeCheck className="absolute left-4 top-3 text-slate-400" size={19} />
            <input
              id="account-holder"
              name="accountHolder"
              value={accountHolder}
              onChange={(event) => setAccountHolder(event.target.value)}
              placeholder="As shown on your bank account"
              autoComplete="name"
              maxLength={100}
              disabled={loading}
              className={inputClass}
            />
          </div>
        </Field>

        <Field
          htmlFor="account-number"
          label="Account number or IBAN"
          error={
            accountNumber && !accountValid
              ? "Use 8 to 34 letters or digits. Spaces are allowed."
              : undefined
          }
        >
          <div className="relative mt-2">
            <CreditCard className="absolute left-4 top-3 text-slate-400" size={19} />
            <input
              id="account-number"
              name="accountNumber"
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value.toUpperCase())}
              placeholder="GB91 BKEN 1000 0041 6100 08"
              autoComplete="off"
              maxLength={42}
              disabled={loading}
              className={inputClass}
            />
          </div>
        </Field>

        <Field
          htmlFor="swift-bic"
          label="SWIFT/BIC"
          error={swiftBic && !swiftValid ? "Enter a valid 8 or 11 character SWIFT/BIC." : undefined}
        >
          <div className="relative mt-2">
            <Landmark className="absolute left-4 top-3 text-slate-400" size={19} />
            <input
              id="swift-bic"
              name="swiftBic"
              value={swiftBic}
              onChange={(event) => setSwiftBic(event.target.value.toUpperCase())}
              placeholder="OPAHGB22XXX"
              autoComplete="off"
              maxLength={14}
              disabled={loading}
              className={inputClass}
            />
          </div>
        </Field>

        <Field
          htmlFor="mobile-number"
          label="Mobile number"
          error={
            mobileNumber && !mobileValid
              ? "Use international format, for example +44 7700 900123."
              : undefined
          }
        >
          <div className="relative mt-2">
            <Phone className="absolute left-4 top-3 text-slate-400" size={19} />
            <input
              id="mobile-number"
              name="mobileNumber"
              type="tel"
              inputMode="tel"
              value={mobileNumber}
              onChange={(event) => setMobileNumber(event.target.value)}
              placeholder="+44 7700 900123"
              autoComplete="tel"
              maxLength={24}
              disabled={loading}
              className={inputClass}
            />
          </div>
        </Field>
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" />
        <p>Your payout details are reviewed before the first transfer.</p>
      </div>

      {error && (
        <p className="mt-5 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <motion.button
        type="submit"
        whileHover={canSubmit && !loading ? { scale: 1.01 } : undefined}
        whileTap={canSubmit && !loading ? { scale: 0.99 } : undefined}
        disabled={!canSubmit || loading}
        className="mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? (
          <>
            <CircleDashed size={20} className="animate-spin" />
            Submitting…
          </>
        ) : (
          "Submit for review"
        )}
      </motion.button>
    </form>
  );
}
