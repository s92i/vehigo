"use client";

import type { PartnerReviewResponse } from "@/features/admin/partner-review/types";
import AnimatedCard from "@/features/admin/components/AnimatedCard";
import DocPreview from "@/features/admin/components/DocPreview";
import axios from "axios";
import {
  ArrowLeft,
  Car,
  CheckCircle,
  Clock,
  FileText,
  Landmark,
  LoaderCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

type ReviewAction = "approve" | "reject";

type ReviewActionResponse = {
  message: string;
  partnerStatus: "approved" | "rejected";
  rejectionReason: string | null;
};

function PartnerReviewPage() {
  const { id } = useParams<{ id: string }>();
  const [partner, setPartner] = useState<
    PartnerReviewResponse["partner"] | null
  >(null);
  const [vehicleDetails, setVehicleDetails] =
    useState<PartnerReviewResponse["vehicle"]>(null);
  const [partnerDocs, setPartnerDocs] =
    useState<PartnerReviewResponse["documents"]>(null);
  const [partnerBank, setPartnerBank] =
    useState<PartnerReviewResponse["bank"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showApprove, setShowApprove] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [submittingAction, setSubmittingAction] =
    useState<ReviewAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const router = useRouter();

  const submitReviewAction = async (action: ReviewAction) => {
    const reason = rejectionReason.trim();

    if (action === "reject" && !reason) {
      setActionError("Enter a reason before rejecting this partner.");
      return;
    }

    setSubmittingAction(action);
    setActionError(null);

    try {
      const { data } = await axios.post<ReviewActionResponse>(
        `/api/admin/reviews/partner/${encodeURIComponent(id)}/${action}`,
        action === "reject" ? { reason } : undefined,
      );

      setPartner((currentPartner) =>
        currentPartner
          ? {
              ...currentPartner,
              partnerStatus: data.partnerStatus,
              rejectionReason: data.rejectionReason,
            }
          : currentPartner,
      );
      setShowApprove(false);
      setShowReject(false);
      setRejectionReason("");
    } catch (requestError: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(requestError)
        ? requestError.response?.data?.message
        : undefined;

      setActionError(message ?? `Unable to ${action} this partner.`);
    } finally {
      setSubmittingAction(null);
    }
  };

  useEffect(() => {
    const controller = new AbortController();

    axios
      .get<PartnerReviewResponse>(
        `/api/admin/reviews/partner/${encodeURIComponent(id)}`,
        { signal: controller.signal },
      )
      .then(({ data }) => {
        setPartner(data.partner);
        setVehicleDetails(data.vehicle);
        setPartnerDocs(data.documents);
        setPartnerBank(data.bank);
      })
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) {
          setError("Unable to load this partner review.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-gray-100 text-gray-500">
        <div className="flex items-center gap-3 text-sm font-medium" role="status">
          <LoaderCircle className="animate-spin" size={20} />
          Loading partner review…
        </div>
      </div>
    );
  }

  if (error || !partner) {
    return (
      <div className="min-h-screen grid place-items-center bg-gray-100 px-4">
        <div className="text-center">
          <p className="text-gray-600">
            {error ?? "Partner review not found."}
          </p>
          <button
            className="mt-4 rounded-full border bg-white px-4 py-2 text-sm hover:bg-gray-50"
            onClick={() => router.back()}
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-100 to-gray-200">
      <div className="sticky top-0 z-40 backdrop-blur-xl bg-white/70 border-b">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center gap-4">
          <button
            className="w-10 h-10 rounded-full border flex items-center justify-center hover:bg-gray-100 transition cursor-pointer"
            onClick={() => router.back()}
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1">
            <div className="font-semibold text-lg">{partner.name}</div>
            <div className="text-xs text-gray-500">{partner.email}</div>
          </div>
          {partner.partnerStatus === "approved" ? (
            <div className="px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 bg-green-100 text-green-700">
              <CheckCircle size={14} />
              Approved
            </div>
          ) : partner.partnerStatus === "rejected" ? (
            <div className="px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 bg-red-100 text-red-700">
              <XCircle size={14} />
              Rejected
            </div>
          ) : (
            <div className="px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 bg-yellow-100 text-yellow-700">
              <Clock size={14} />
              Pending
            </div>
          )}
        </div>
      </div>
      <main className="max-w-7xl mx-auto px-4 py-12 grid lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2 space-y-8">
          <AnimatedCard title="Vehicle Details" icon={<Car size={18} />}>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Vehicle Type</span>
              <span className="font-medium capitalize">
                {vehicleDetails?.type ?? "Not provided"}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Registration Number</span>
              <span className="font-medium capitalize">
                {vehicleDetails?.number ?? "Not provided"}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Model</span>
              <span className="font-medium capitalize">
                {vehicleDetails?.model ?? "Not provided"}
              </span>
            </div>
          </AnimatedCard>
          <AnimatedCard title="Documents" icon={<FileText size={18} />}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <DocPreview document={partnerDocs?.govId} label="Government ID" />
              <DocPreview
                document={partnerDocs?.registrationCert}
                label="Registration Certificate"
              />
              <DocPreview
                document={partnerDocs?.license}
                label="Driving License"
              />
            </div>
          </AnimatedCard>
        </div>
        <div className="space-y-8">
          <AnimatedCard title="Bank Details" icon={<Landmark size={18} />}>
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-gray-500">Account Holder</span>
              <span className="text-right font-medium">
                {partnerBank?.accountHolder ?? "Not provided"}
              </span>
            </div>
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-gray-500">Account Number</span>
              <span className="text-right font-medium">
                {partnerBank?.accountNumber ?? "Not provided"}
              </span>
            </div>
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-gray-500">SWIFT / BIC</span>
              <span className="text-right font-medium uppercase">
                {partnerBank?.swiftBic ?? "Not provided"}
              </span>
            </div>
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-gray-500">Status</span>
              <span className="text-right font-medium capitalize">
                {partnerBank?.status.replace("_", " ") ?? "Not provided"}
              </span>
            </div>
          </AnimatedCard>
          {partner.partnerStatus === "rejected" && partner.rejectionReason && (
            <AnimatedCard title="Rejection Reason" icon={<XCircle size={18} />}>
              <p className="text-sm leading-6 text-red-700">
                {partner.rejectionReason}
              </p>
            </AnimatedCard>
          )}
          {partner?.partnerStatus == "pending" && (
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-[32px] p-8 shadow-xl space-y-6"
            >
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck size={18} />
                Admin Check
              </div>
              <p className="text-sm text-gray-500">
                Verify documents carefully before approving
              </p>
              <div className="flex flex-col gap-4">
                <button
                  className="py-3 rounded-2xl bg-linear-to-r from-black to-gray-800 text-white font-semibold hover:opacity-90 transition cursor-pointer"
                  onClick={() => {
                    setActionError(null);
                    setShowApprove(true);
                  }}
                >
                  Approve
                </button>
                <button
                  className="py-3 rounded-2xl border font-semibold hover:bg-gray-100 transition cursor-pointer"
                  onClick={() => {
                    setActionError(null);
                    setShowReject(true);
                  }}
                >
                  Reject
                </button>
              </div>
            </motion.div>
          )}
        </div>
      </main>
      {
        <>
          <AnimatePresence>
            {showApprove && (
              <motion.div
                className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center px-4"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.div
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  className="bg-white rounded-3xl p-6 w-full max-w-sm"
                  aria-busy={submittingAction === "approve"}
                >
                  <h2 className="text-lg font-bold">Approve Partner ?</h2>
                  <p className="text-sm text-gray-500 mt-2">
                    Confirm all information has been verified
                  </p>
                  <div className="flex gap-3 mt-6">
                    <button
                      className="flex-1 py-2 rounded-xl border cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => setShowApprove(false)}
                      disabled={submittingAction !== null}
                    >
                      Cancel
                    </button>
                    <button
                      className="flex flex-1 items-center justify-center gap-2 py-2 rounded-xl bg-black text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => void submitReviewAction("approve")}
                      disabled={submittingAction !== null}
                    >
                      {submittingAction === "approve" && (
                        <LoaderCircle className="animate-spin" size={16} />
                      )}
                      {submittingAction === "approve" ? "Approving…" : "Approve"}
                    </button>
                  </div>
                  {actionError && (
                    <p className="mt-3 text-sm text-red-600" role="alert">
                      {actionError}
                    </p>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {showReject && (
              <motion.div
                className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center px-4"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.div
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  className="bg-white rounded-3xl p-6 w-full max-w-sm"
                  aria-busy={submittingAction === "reject"}
                >
                  <h2 className="text-lg font-bold">Reject Partner ?</h2>
                  <textarea
                    placeholder="Enter rejection reason"
                    className="w-full mt-3 border rounded-xl p-3 text-sm disabled:bg-gray-100"
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    maxLength={500}
                    rows={4}
                    disabled={submittingAction !== null}
                    aria-label="Rejection reason"
                  />
                  <div className="flex gap-3 mt-6">
                    <button
                      className="flex-1 py-2 rounded-xl border cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => setShowReject(false)}
                      disabled={submittingAction !== null}
                    >
                      Cancel
                    </button>
                    <button
                      className="flex flex-1 items-center justify-center gap-2 py-2 rounded-xl bg-red-600/90 text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => void submitReviewAction("reject")}
                      disabled={
                        submittingAction !== null || !rejectionReason.trim()
                      }
                    >
                      {submittingAction === "reject" && (
                        <LoaderCircle className="animate-spin" size={16} />
                      )}
                      {submittingAction === "reject" ? "Rejecting…" : "Reject"}
                    </button>
                  </div>
                  {actionError && (
                    <p className="mt-3 text-sm text-red-600" role="alert">
                      {actionError}
                    </p>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      }
    </div>
  );
}

export default PartnerReviewPage;
