"use client";

import axios from "axios";
import {
  Car,
  CheckCircle2,
  Clock,
  LoaderCircle,
  User,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import Image from "next/image";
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
};

type VideoKycListItem = ContentListItem & {
  videoKycStatus: "pending" | "in_progress";
};

function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("partner");
  const [partnerReviews, setPartnerReviews] = useState<ContentListItem[]>([]);
  const [pendingKyc, setPendingKyc] = useState<VideoKycListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const vehicleReviews: ContentListItem[] = [];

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
        setStats(dashboardResponse.data.stats);
        setPartnerReviews(dashboardResponse.data.pendingPartnerReviews);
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
  }, []);

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-100 to-gray-200">
      <div className="sticky top-0 bg-white/80 backdrop-blur-lg border-b z-40">
        <div className="max-w-7xl mx-auto h-16 px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Image
              src="/logo0.png"
              alt="Vehigo"
              width={72}
              height={42}
              priority
              className="h-auto w-[62px] object-contain sm:w-[68px]"
            />
          </div>
          <div className="flex items-center gap-2 text-xs px-3 py-1.5 rounded-full bg-black text-white">
            <User size={14} />
            Admin Dashboard
          </div>
        </div>
      </div>
      <main className="max-w-7xl mx-auto px-6 py-12 space-y-16">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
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
      </main>
    </div>
  );
}

export default AdminDashboard;
