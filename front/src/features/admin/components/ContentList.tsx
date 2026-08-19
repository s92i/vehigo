"use client";

import { ArrowRight, CheckCircle2, User } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";

export type ContentListItem = {
  _id: string;
  name: string;
  email: string;
  vehicleType?: string;
  vehicleModel?: string;
  vehicleNumber?: string;
  videoKycStatus?: "pending" | "in_progress";
};

type ContentListProps = {
  data: ContentListItem[];
  type: "partner" | "kyc" | "vehicle";
};

function ContentList({ data, type }: ContentListProps) {
  const router = useRouter();

  if (data.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="bg-white rounded-2xl py-16 text-center border border-dashed border-gray-200 shadow-sm"
      >
        <div className="w-12 h-12 rounded-xl bg-green-50 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 size={22} className="text-green-400" />
        </div>
        <p className="font-bold text-gray-800 text-base">All caught up</p>
        <p className="text-sm text-gray-400 mt-1">No pending items right now</p>
      </motion.div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1 mb-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
          {type === "partner"
            ? "Partner Reviews Queue"
            : type === "kyc"
              ? "Pending Video KYC Queue"
              : "Vehicle Reviews Queue"}
        </p>
        <p className="text-xs text-gray-400">{data.length} items</p>
      </div>
      {data.map((item, index) => {
        const name = item.name;
        const email = item.email;
        const initial = name.trim().charAt(0).toUpperCase();

        return (
          <motion.div
            key={item._id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
            whileHover={{ y: -3, boxShadow: "0 8px 30px rgba(0,0,0,0.08)" }}
            className="bg-white border border-gray-100 rounded-2xl px-5 py-4 flex items-center justify-between gap-4 shadow-sm transition-shadow"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 bg-purple-100 text-purple-800">
                {initial || <User size={14} />}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-gray-900">
                  {name}
                </p>
                <p className="truncate text-xs text-gray-500">{email}</p>
                {type === "vehicle" && (
                  <p className="mt-1 truncate text-[11px] font-medium text-gray-500">
                    <span className="capitalize">
                      {[item.vehicleType, item.vehicleModel]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {item.vehicleNumber ? ` · ${item.vehicleNumber}` : ""}
                  </p>
                )}
                {type === "kyc" && item.videoKycStatus && (
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-amber-600">
                    {item.videoKycStatus === "in_progress"
                      ? "Call started"
                      : "Waiting to start"}
                  </p>
                )}
              </div>
            </div>
            <div className="shrink-0">
              <motion.button
                whileTap={{ scale: 0.96 }}
                className="flex items-center gap-2 rounded-xl bg-neutral-950 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 sm:px-4 sm:text-sm cursor-pointer"
                onClick={() => {
                  if (type === "partner") {
                    router.push(`/admin/reviews/partner/${item._id}`);
                    return;
                  }

                  if (type === "kyc") {
                    router.push(
                      `/video-kyc?partnerId=${encodeURIComponent(item._id)}`,
                    );
                    return;
                  }

                  router.push(`/admin/reviews/vehicle/${item._id}`);
                }}
              >
                {type === "kyc"
                  ? item.videoKycStatus === "in_progress"
                    ? "Resume call"
                    : "Start call"
                  : "Review"}{" "}
                <ArrowRight size={15} />
              </motion.button>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export default ContentList;
