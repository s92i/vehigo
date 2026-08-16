"use client";

import axios from "axios";
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle,
  CircleDashed,
  CreditCard,
  Landmark,
  Phone,
} from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  advancePartnerOnboarding,
  setPartnerReviewState,
} from "@/redux/userSlice";
import { useAppDispatch } from "@/redux/store";

const SWIFT_BIC_REGEX = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/;

type BankSubmissionResponse = {
  partnerOnboardingSteps: number;
  partnerStatus: "pending";
  rejectionReason: null;
};

const getRequestError = (error: unknown, fallback: string) => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? fallback;
  }

  return fallback;
};

function BankOnboardingPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [accountHolder, setAccountHolder] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [swiftBic, setSwiftBic] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const sanitizedSwift = swiftBic.trim().toUpperCase();

  const isNameValid = accountHolder.trim().length >= 3;
  const isAccountValid = accountNumber.trim().length >= 9;
  const isSwiftValid = SWIFT_BIC_REGEX.test(sanitizedSwift);
  const isMobileValid = mobileNumber.trim().length == 13;

  const canSubmit =
    isNameValid && isAccountValid && isSwiftValid && isMobileValid;

  const handleBank = async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await axios.post<BankSubmissionResponse>(
        "/api/partner/onboarding/bank",
        {
          accountHolder,
          accountNumber,
          swiftBic: sanitizedSwift,
          mobileNumber,
        },
      );

      dispatch(advancePartnerOnboarding(data.partnerOnboardingSteps));
      dispatch(
        setPartnerReviewState({
          partnerStatus: data.partnerStatus,
          rejectionReason: data.rejectionReason,
        }),
      );
      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      setError(getRequestError(error, "Unable to save bank details"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleGetBank = async () => {
      try {
        const { data } = await axios.get("/api/partner/onboarding/bank");
        if (!data.partnerBank) {
          return;
        }

        setAccountHolder(data.partnerBank.accountHolder ?? "");
        setAccountNumber(data.partnerBank.accountNumber ?? "");
        setSwiftBic(data.partnerBank.swiftBic ?? "");
        setMobileNumber(data.mobileNumber);
      } catch (error: unknown) {
        setError(getRequestError(error, "Unable to load bank details"));
      }
    };
    handleGetBank();
  }, []);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-xl bg-white rounded-3xl border border-gray-200 shadow-[0_25px_70px_rgba(0,0,0,0.15)] p-6 sm:p-8"
      >
        <div className="relative text-center">
          <button
            className="absolute left-0 top-0 w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center hover:bg-gray-100 transition cursor-pointer"
            onClick={() => router.back()}
          >
            <ArrowLeft size={18} />
          </button>
          <p className="text-xs text-gray-500 font-medium">step 3 of 3</p>
          <h1 className="text-2xl font-bold mt-1">Bank & Payout Setup</h1>
          <p className="text-sm text-gray-500 mt-2">Used for partner payouts</p>
        </div>
        <div className="mt-8 space-y-6">
          <div>
            <label
              htmlFor="ahn"
              className="text-xs font-semibold text-gray-500"
            >
              Account holder name
            </label>
            <div className="flex items-center gap-2 mt-2">
              <div className="text-gray-400">
                <BadgeCheck />
              </div>
              <input
                type="text"
                id="ahn"
                placeholder="As per bank records"
                className={`flex-1 border-b pb-2 text-sm focus:outline-none ${!isNameValid && accountHolder.length > 0 ? "border-red-400 focus:border-red-500" : "border-gray-300 focus:border-black"}`}
                onChange={(e) => setAccountHolder(e.target.value)}
                value={accountHolder}
              />
            </div>
            {!isNameValid && accountHolder.length > 0 && (
              <p className="mt-1 text-xs text-red-500">
                Minimum 3 characters required
              </p>
            )}
          </div>
          <div>
            <label htmlFor="an" className="text-xs font-semibold text-gray-500">
              Bank account number
            </label>
            <div className="flex items-center gap-2 mt-2">
              <div className="text-gray-400">
                <CreditCard />
              </div>
              <input
                type="text"
                id="an"
                placeholder="GB91BKEN10000041610008"
                className={`flex-1 border-b pb-2 text-sm focus:outline-none ${!isAccountValid && accountNumber.length > 0 ? "border-red-400 focus:border-red-500" : "border-gray-300 focus:border-black"}`}
                onChange={(e) => setAccountNumber(e.target.value)}
                value={accountNumber}
              />
            </div>
            {!isAccountValid && accountNumber.length > 0 && (
              <p className="mt-1 text-xs text-red-500">
                Account number must be at least 9 digits
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="bic"
              className="text-xs font-semibold text-gray-500"
            >
              SWIFT/BIC
            </label>
            <div className="flex items-center gap-2 mt-2">
              <div className="text-gray-400">
                <Landmark />
              </div>
              <input
                type="text"
                id="bic"
                placeholder="OPAHGB22XXX"
                className={`flex-1 border-b pb-2 text-sm focus:outline-none ${!isSwiftValid && swiftBic.length > 0 ? "border-red-400 focus:border-red-500" : "border-gray-300 focus:border-black"}`}
                onChange={(e) => setSwiftBic(e.target.value)}
                value={swiftBic.toUpperCase()}
              />
            </div>
            {!isSwiftValid && swiftBic.length > 0 && (
              <p className="mt-1 text-xs text-red-500">
                Invalid Swift/BIC code
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="mob"
              className="text-xs font-semibold text-gray-500"
            >
              Mobile number
            </label>
            <div className="flex items-center gap-2 mt-2">
              <div className="text-gray-400">
                <Phone />
              </div>
              <input
                type="text"
                id="mob"
                placeholder="+44 7700 900123"
                className={`flex-1 border-b pb-2 text-sm focus:outline-none ${!isMobileValid && mobileNumber.length > 0 ? "border-red-400 focus:border-red-500" : "border-gray-300 focus:border-black"}`}
                onChange={(e) => setMobileNumber(e.target.value)}
                value={mobileNumber}
              />
            </div>
            {!isMobileValid && mobileNumber.length > 0 && (
              <p className="mt-1 text-xs text-red-500">
                Enter a valid 13-digit mobile number
              </p>
            )}
          </div>
        </div>
        <div className="mt-6 flex items-start gap-3 text-xs text-gray-500">
          <CheckCircle size={16} className="mt-0.5" />
          <p>
            Bank details are verified before first payout. This usually takes
            24-48 hours
          </p>
        </div>
        {error && <p className="text-red-500 mt-4">*{error}</p>}
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          className="mt-8 w-full h-14 rounded-2xl bg-black text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-40 transition cursor-pointer"
          onClick={handleBank}
          disabled={!canSubmit || loading}
        >
          {loading ? (
            <CircleDashed className="text-white animate-spin" />
          ) : (
            "Continue"
          )}
        </motion.button>
      </motion.div>
    </div>
  );
}

export default BankOnboardingPage;
