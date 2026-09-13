"use client";

import axios from "axios";
import {
  Car,
  CheckCircle2,
  Clock,
  LoaderCircle,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import Kpi from "./Kpi";
import TabButton from "./TabButton";
import { AnimatePresence, motion } from "motion/react";
import ContentList, { type ContentListItem } from "./ContentList";

type Stats = {
  totalApprovedPartners: number;
  totalPartners: number;
  totalPendingPartners: number;
  totalRejectedPartners: number;
};

type Tab = "kyc" | "partner" | "vehicle";

type DashboardResponse = {
  stats: Stats;
  pendingPartnerReviews: ContentListItem[];
  pendingVehicleReviews: ContentListItem[];
};

type VideoKycListItem = ContentListItem & {
  videoKycStatus: "pending" | "in_progress";
};

function ReviewCentre() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("partner");
  const [partnerReviews, setPartnerReviews] = useState<ContentListItem[]>([]);
  const [pendingKyc, setPendingKyc] = useState<VideoKycListItem[]>([]);
  const [vehicleReviews, setVehicleReviews] = useState<ContentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      axios.get<DashboardResponse>("/api/admin/dashboard", {
        signal: controller.signal,
      }),
      axios.get<VideoKycListItem[]>("/api/admin/video-kyc/pending", {
        signal: controller.signal,
      }),
    ])
      .then(([dashboardResponse, videoKycResponse]) => {
        if (controller.signal.aborted) return;
        setError(null);
        setStats(dashboardResponse.data.stats);
        setPartnerReviews(dashboardResponse.data.pendingPartnerReviews);
        setVehicleReviews(dashboardResponse.data.pendingVehicleReviews);
        setPendingKyc(videoKycResponse.data);
      })
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) {
          console.error("Unable to load the admin dashboard", requestError);
          setError("Unable to load the admin dashboard.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="space-y-8">
      <div className="space-y-8">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gray-400">
              Admin workspace
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
              Review centre
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-gray-500">
              Move partner applications, identity calls, and vehicles through one clear approval flow.
            </p>
          </div>
          <span className="inline-flex w-fit rounded-full bg-black px-4 py-2 text-xs font-semibold text-white">
            {partnerReviews.length + pendingKyc.length + vehicleReviews.length} pending reviews
          </span>
        </header>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-6">
          <Kpi
            label="Total Partners"
            value={stats?.totalPartners ?? "—"}
            icon={<Users />}
            variant="totalPartners"
          />
          <Kpi
            label="Approved Partners"
            value={stats?.totalApprovedPartners ?? "—"}
            icon={<CheckCircle2 />}
            variant="approved"
          />
          <Kpi
            label="Pending Partners"
            value={stats?.totalPendingPartners ?? "—"}
            icon={<Clock />}
            variant="pending"
          />
          <Kpi
            label="Rejected Partners"
            value={stats?.totalRejectedPartners ?? "—"}
            icon={<XCircle />}
            variant="rejected"
          />
        </div>
        <div className="bg-white rounded-2xl p-2 shadow-lg border border-gray-100 flex flex-wrap gap-2">
          <TabButton
            active={activeTab === "partner"}
            count={partnerReviews.length}
            icon={<Users size={15} />}
            onClick={() => setActiveTab("partner")}
          >
            Pending Partner Reviews
          </TabButton>
          <TabButton
            active={activeTab === "kyc"}
            count={pendingKyc.length}
            icon={<Video size={15} />}
            onClick={() => setActiveTab("kyc")}
          >
            Pending Video KYC
          </TabButton>
          <TabButton
            active={activeTab === "vehicle"}
            count={vehicleReviews.length}
            icon={<Car size={15} />}
            onClick={() => setActiveTab("vehicle")}
          >
            Pending Vehicle Reviews
          </TabButton>
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="space-y-3"
          >
            {loading ? (
              <div
                className="flex min-h-48 items-center justify-center gap-3 rounded-2xl border border-gray-100 bg-white text-sm font-medium text-gray-500 shadow-sm"
                role="status"
              >
                <LoaderCircle className="animate-spin" size={20} />
                Loading review queues…
              </div>
            ) : error ? (
              <div
                className="min-h-48 rounded-2xl border border-red-100 bg-red-50 px-6 py-16 text-center text-sm text-red-700"
                role="alert"
              >
                {error}
                <button className="ml-3 underline" onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>Try again</button>
              </div>
            ) : (
              <>
                {activeTab === "partner" && (
                  <ContentList data={partnerReviews} type="partner" />
                )}
                {activeTab === "kyc" && (
                  <ContentList data={pendingKyc} type="kyc" />
                )}
                {activeTab === "vehicle" && (
                  <ContentList data={vehicleReviews} type="vehicle" />
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

export default ReviewCentre;
