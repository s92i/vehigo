"use client";

import axios from "axios";
import AgoraVideoRoom from "./AgoraVideoRoom";
import type { VideoCallCredentials, VideoKycSession } from "../types";
import { useAppDispatch } from "@/redux/store";
import { setUserData, type UserProfile } from "@/redux/userSlice";
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  Video,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type ReviewAction = "approve" | "reject";

const getRequestMessage = (error: unknown, fallback: string) =>
  axios.isAxiosError<{ message?: string }>(error)
    ? (error.response?.data?.message ?? fallback)
    : fallback;

export default function VideoKycExperience({
  partnerId,
}: {
  partnerId?: string;
}) {
  const dispatch = useAppDispatch();
  const [session, setSession] = useState<VideoKycSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [callEnded, setCallEnded] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reviewAction, setReviewAction] = useState<ReviewAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmApproval, setConfirmApproval] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [rejoining, setRejoining] = useState(false);
  const hasMarkedStarted = useRef(false);
  const sessionRevision = useRef(0);
  const sessionController = useRef<AbortController | null>(null);

  const fetchSession = useCallback(
    async (signal?: AbortSignal, credentials = true) => {
      const { data } = await axios.get<VideoKycSession>(
        "/api/video-kyc/session",
        {
          params: { partnerId, credentials },
          signal,
          timeout: 15_000,
        },
      );
      return data;
    },
    [partnerId],
  );

  useEffect(() => {
    const controller = new AbortController();
    sessionController.current = controller;

    void fetchSession(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setSession(data);
        setPageError(null);
        setCallEnded(false);
        hasMarkedStarted.current = data.status === "in_progress";
      })
      .catch((error: unknown) => {
        if (!axios.isCancel(error)) {
          setPageError(
            getRequestMessage(error, "Unable to load this video verification."),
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
      sessionRevision.current += 1;
    };
  }, [fetchSession]);

  const sessionStatus = session?.status;
  const requesterRole = session?.requesterRole;

  // Receive the other participant's review outcome without restarting the call.
  useEffect(() => {
    if (sessionStatus !== "pending" && sessionStatus !== "in_progress") return;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const revision = sessionRevision.current;
      try {
        const data = await fetchSession(controller.signal, false);
        if (controller.signal.aborted || revision !== sessionRevision.current)
          return;
        const active =
          data.status === "pending" || data.status === "in_progress";
        if (!active) sessionRevision.current += 1;
        setSession((current) => ({
          ...data,
          call: active ? (current?.call ?? null) : null,
        }));
        setSyncError(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          axios.isAxiosError(error) &&
          [401, 403, 404].includes(error.response?.status ?? 0)
        ) {
          setPageError(
            "Your access to this verification has ended. Return to the dashboard and sign in again.",
          );
        } else {
          setSyncError(
            "Unable to refresh the review status. Checking again shortly.",
          );
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 5_000);
      }
    };
    timer = setTimeout(poll, 5_000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [fetchSession, sessionStatus]);

  // Keep the partner dashboard's next onboarding stage in sync after a decision.
  useEffect(() => {
    if (requesterRole !== "partner" || !sessionStatus) return;
    const controller = new AbortController();
    void axios
      .get<UserProfile>("/api/user/me", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) dispatch(setUserData(data));
      })
      .catch(() => {
        /* The next dashboard load can retry profile synchronization. */
      });
    return () => controller.abort();
  }, [dispatch, requesterRole, sessionStatus]);

  const refreshCredentials =
    useCallback(async (): Promise<VideoCallCredentials | null> => {
      const revision = ++sessionRevision.current;
      const signal = sessionController.current?.signal;
      const data = await fetchSession(signal);
      if (signal?.aborted || revision !== sessionRevision.current) return null;
      setSession(data);
      setSyncError(null);
      return data.call;
    }, [fetchSession]);

  const rejoinCall = async () => {
    setRejoining(true);
    setActionError(null);
    try {
      const call = await refreshCredentials();
      if (call) setCallEnded(false);
    } catch (error) {
      setActionError(
        getRequestMessage(
          error,
          "Unable to rejoin this verification. Try again.",
        ),
      );
    } finally {
      setRejoining(false);
    }
  };

  const markCallStarted = useCallback(async () => {
    if (hasMarkedStarted.current) {
      return;
    }

    hasMarkedStarted.current = true;

    try {
      await axios.post("/api/video-kyc/session", {
        action: "start",
        partnerId,
      });
      setSession((current) =>
        current?.status === "pending"
          ? { ...current, status: "in_progress" }
          : current,
      );
    } catch (error) {
      hasMarkedStarted.current = false;
      console.error("Unable to mark the video KYC call as started", error);
    }
  }, [partnerId]);

  const submitReview = async (action: ReviewAction) => {
    if (!session || session.requesterRole !== "admin") {
      return;
    }

    const reason = rejectionReason.trim();

    if (action === "reject" && !reason) {
      setActionError("Enter feedback before rejecting this verification.");
      return;
    }

    setReviewAction(action);
    setActionError(null);
    sessionRevision.current += 1;

    try {
      const { data } = await axios.post<{
        rejectionReason: string | null;
        status: "approved" | "rejected";
      }>(
        `/api/admin/video-kyc/${encodeURIComponent(session.partner.id)}/${action}`,
        action === "reject" ? { reason } : undefined,
      );

      sessionRevision.current += 1;
      setSession((current) =>
        current
          ? {
              ...current,
              call: null,
              rejectionReason: data.rejectionReason,
              status: data.status,
            }
          : current,
      );
      setConfirmApproval(false);
      setRejectionReason("");
    } catch (error) {
      setActionError(
        getRequestMessage(error, `Unable to ${action} this verification.`),
      );
    } finally {
      setReviewAction(null);
    }
  };

  const requestRetry = async () => {
    setReviewAction("approve");
    setActionError(null);
    sessionRevision.current += 1;

    try {
      await axios.post("/api/video-kyc/session", { action: "retry" });
      setSession((current) =>
        current
          ? {
              ...current,
              call: null,
              status: "pending",
              rejectionReason: null,
            }
          : current,
      );
      setCallEnded(true);
      hasMarkedStarted.current = false;
      const call = await refreshCredentials();
      setPageError(null);
      if (call) setCallEnded(false);
    } catch (error) {
      setActionError(
        getRequestMessage(
          error,
          "Unable to request another verification call.",
        ),
      );
    } finally {
      setReviewAction(null);
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 text-slate-600">
        <div
          className="flex items-center gap-3 text-sm font-semibold"
          role="status"
        >
          <LoaderCircle className="animate-spin" size={20} />
          Loading secure verification…
        </div>
      </main>
    );
  }

  if (pageError || !session) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
        <section className="w-full max-w-lg rounded-3xl border border-red-100 bg-white p-8 text-center shadow-xl">
          <TriangleAlert className="mx-auto text-red-600" size={30} />
          <h1 className="mt-4 text-xl font-bold">Video KYC unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {pageError ?? "This verification session could not be found."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft size={16} />
            Return to dashboard
          </Link>
        </section>
      </main>
    );
  }

  const isAdmin = session.requesterRole === "admin";
  const callActive = Boolean(session.call) && !callEnded;

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="Return to dashboard"
              className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:bg-slate-50"
            >
              <ArrowLeft size={18} />
            </Link>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">
                Secure identity check
              </p>
              <h1 className="mt-1 text-2xl font-bold">
                Video KYC verification
              </h1>
            </div>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold capitalize shadow-sm">
            <ShieldCheck size={15} />
            {session.status.replaceAll("_", " ")}
          </span>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section>
            {callActive && session.call ? (
              <AgoraVideoRoom
                key={`${session.call.roomId}:${session.call.userId}`}
                call={session.call}
                remoteName={isAdmin ? session.partner.name : "Vehigo reviewer"}
                remoteUserId={
                  isAdmin ? `partner-${session.partner.id}` : undefined
                }
                refreshCredentials={refreshCredentials}
                onJoin={() => void markCallStarted()}
                onLeave={() => setCallEnded(true)}
              />
            ) : (
              <div className="grid min-h-[520px] place-items-center rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
                {session.status === "approved" ? (
                  <div>
                    <BadgeCheck
                      className="mx-auto text-emerald-600"
                      size={44}
                    />
                    <h2 className="mt-5 text-2xl font-bold">
                      Verification approved
                    </h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
                      Video KYC is complete and the partner can continue to the
                      next onboarding stage.
                    </p>
                    <Link
                      href="/"
                      className="mt-6 inline-flex rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      Continue to dashboard
                    </Link>
                  </div>
                ) : session.status === "rejected" ? (
                  <div>
                    <XCircle className="mx-auto text-red-600" size={44} />
                    <h2 className="mt-5 text-2xl font-bold">
                      Another call is required
                    </h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
                      {session.rejectionReason ??
                        "The verification could not be completed."}
                    </p>
                    {!isAdmin && (
                      <button
                        type="button"
                        onClick={() => void requestRetry()}
                        disabled={reviewAction !== null}
                        className="mt-6 inline-flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {reviewAction ? (
                          <LoaderCircle className="animate-spin" size={16} />
                        ) : (
                          <RotateCcw size={16} />
                        )}
                        Request another call
                      </button>
                    )}
                  </div>
                ) : session.status === "not_required" ? (
                  <div>
                    <Clock3 className="mx-auto text-slate-500" size={42} />
                    <h2 className="mt-5 text-2xl font-bold">Not ready yet</h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
                      Video KYC unlocks after the initial application review is
                      approved.
                    </p>
                  </div>
                ) : (
                  <div>
                    <Video className="mx-auto text-slate-700" size={44} />
                    <h2 className="mt-5 text-2xl font-bold">Call ended</h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
                      {isAdmin
                        ? "Record the verification decision using the review panel."
                        : "Your call has ended. The admin will record the outcome shortly."}
                    </p>
                    <button
                      type="button"
                      onClick={() => void rejoinCall()}
                      disabled={rejoining}
                      className="mt-6 inline-flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {rejoining ? (
                        <LoaderCircle className="animate-spin" size={16} />
                      ) : (
                        <RotateCcw size={16} />
                      )}
                      Rejoin call
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          <aside className="space-y-5">
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 font-semibold">
                <Camera size={18} />
                Participant
              </div>
              <p className="mt-4 font-bold">{session.partner.name}</p>
              <p className="mt-1 break-all text-sm text-slate-500">
                {session.partner.email}
              </p>
              <div className="mt-5 rounded-2xl bg-slate-100 p-4 text-xs leading-5 text-slate-600">
                {isAdmin
                  ? "Confirm the participant’s face and identity details against the documents submitted during onboarding."
                  : "Keep your identity document ready and your face clearly visible. A Vehigo reviewer will guide you through the check."}
              </div>
            </section>

            {isAdmin &&
              (session.status === "pending" ||
                session.status === "in_progress") && (
                <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center gap-2 font-semibold">
                    <ShieldCheck size={18} />
                    KYC decision
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    Submit an outcome after completing the identity call.
                  </p>

                  {confirmApproval ? (
                    <div className="mt-5 rounded-2xl bg-emerald-50 p-4">
                      <p className="text-sm font-semibold text-emerald-950">
                        Confirm this partner passed Video KYC?
                      </p>
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmApproval(false)}
                          disabled={reviewAction !== null}
                          className="flex-1 rounded-xl border border-emerald-200 bg-white py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitReview("approve")}
                          disabled={reviewAction !== null}
                          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 py-2 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          {reviewAction === "approve" && (
                            <LoaderCircle className="animate-spin" size={15} />
                          )}
                          Confirm
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setConfirmApproval(true);
                      }}
                      disabled={reviewAction !== null}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 py-3 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 size={17} />
                      Approve Video KYC
                    </button>
                  )}

                  <div className="my-5 flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    Or request another call
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>

                  <textarea
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    maxLength={500}
                    rows={4}
                    placeholder="Explain what must be corrected"
                    aria-label="Video KYC rejection reason"
                    disabled={reviewAction !== null}
                    className="w-full resize-none rounded-2xl border border-slate-200 p-3 text-sm outline-none focus:border-red-400 disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => void submitReview("reject")}
                    disabled={reviewAction !== null || !rejectionReason.trim()}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 py-3 text-sm font-semibold text-red-700 disabled:opacity-40 cursor-pointer"
                  >
                    {reviewAction === "reject" ? (
                      <LoaderCircle className="animate-spin" size={16} />
                    ) : (
                      <XCircle size={17} />
                    )}
                    Request another KYC call
                  </button>
                </section>
              )}

            {actionError && (
              <div
                className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                role="alert"
              >
                {actionError}
              </div>
            )}
            {syncError && (
              <p
                role="status"
                className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900"
              >
                {syncError}
              </p>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
