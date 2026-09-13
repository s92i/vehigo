import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Ride from "@/models/ride.model";
import Vehicle from "@/models/vehicle.model";
import { Types, type PipelineStage } from "mongoose";
import { RideError } from "@/features/rides/server";
import { availablePartnerFilter, approvedVehicleFilter } from "@/features/rides/policy";
import type { ActivityPage, AdminRide, OperationsOverview, RidePage, RideStatus } from "./types";

export async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.email) throw new RideError("Please sign in again.", 401);
  if (session.user.role !== "admin") throw new RideError("Admin access required.", 403);
  await connectDb();
  const admin = await User.findOne({ email: session.user.email.trim().toLowerCase(), role: "admin" }).select("_id").lean();
  if (!admin) throw new RideError("Admin access required.", 403);
}

export function readFilters(params: URLSearchParams, now = new Date()) {
  const range = params.get("range") || "30";
  if (!["7", "30", "90", "all"].includes(range)) throw new RideError("Choose a valid date range.");
  const start = range === "all" ? null : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - Number(range) + 1));
  const pageText = params.get("page") || "1";
  const page = Number(pageText);
  if (!/^\d+$/.test(pageText) || !Number.isSafeInteger(page) || page < 1 || page > 10000) throw new RideError("Choose a valid page.");
  const q = (params.get("q") || "").trim();
  if (q.length > 100) throw new RideError("Keep searches to 100 characters or fewer.");
  const status = params.get("status") || "all";
  const vehicle = params.get("vehicle") || "all";
  const payment = params.get("payment") || "all";
  const kind = params.get("kind") || "all";
  if (!["all", "active", "pending", "accepted", "completed", "cancelled", "expired"].includes(status)
    || !["all", "bike", "car", "auto", "loading", "truck"].includes(vehicle)
    || !["all", "cash", "paid", "pending", "refund_pending", "refunded", "unselected"].includes(payment)
    || !["all", "rides", "payments", "reviews", "accounts"].includes(kind)) throw new RideError("Choose valid filters.");
  return { range, start, now, page, q, status, vehicle, payment, kind };
}
type Filters = ReturnType<typeof readFilters>;
export const effectiveStatus = (now: Date) => ({ $cond: [{ $and: [{ $eq: ["$status", "pending"] }, { $lte: ["$expiresAt", now] }] }, "expired", "$status"] });
const timeMatch = (start: Date | null, now: Date) => ({ ...(start ? { $gte: start } : {}), $lte: now });
const personLookup = (localField: string, as: string): PipelineStage.Lookup => ({ $lookup: { from: User.collection.name, localField, foreignField: "_id", pipeline: [{ $project: { name: 1, email: 1 } }], as } });
const people = () => [personLookup("rider", "riderInfo"), personLookup("partner", "partnerInfo")];
const rideProjection: PipelineStage.Project = { $project: {
  _id: 0, id: { $toString: "$_id" }, status: 1, vehicleType: 1, pickup: "$pickupLabel", drop: "$dropLabel",
  riderName: { $ifNull: [{ $arrayElemAt: ["$riderInfo.name", 0] }, "Deleted rider"] }, riderEmail: { $arrayElemAt: ["$riderInfo.email", 0] },
  partnerName: { $ifNull: ["$partnerName", { $arrayElemAt: ["$partnerInfo.name", 0] }] }, partnerEmail: { $arrayElemAt: ["$partnerInfo.email", 0] },
  vehicleModel: 1, vehicleNumber: 1, distanceKm: 1, estimatedFare: 1, waitingCharge: 1, paymentMethod: 1, paymentStatus: 1, paymentAmount: 1,
  createdAt: 1, acceptedAt: 1, completedAt: 1, cancelledAt: 1, expiresAt: 1, checkoutConfirmedAt: 1, paidAt: 1,
  journeyStage: 1, onWayAt: 1, arrivedAt: 1, startedAt: 1,
} };

export function ridesPipeline(filters: Filters): PipelineStage[] {
  const { start, now, status, vehicle, payment, q, page } = filters;
  const pipeline: PipelineStage[] = [{ $match: { createdAt: timeMatch(start, now), ...(vehicle !== "all" ? { vehicleType: vehicle } : {}) } }, { $set: { status: effectiveStatus(now) } }];
  if (status !== "all") pipeline.push({ $match: { status: status === "active" ? { $in: ["pending", "accepted"] } : status } });
  if (payment !== "all") pipeline.push({ $match: payment === "cash" ? { paymentMethod: "cash" } : payment === "unselected" ? { paymentMethod: { $exists: false } } : { paymentStatus: payment } });
  if (q) {
    pipeline.push(...people());
    const regex = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches: Record<string, unknown>[] = ["pickupLabel", "dropLabel", "partnerName", "vehicleModel", "vehicleNumber", "riderInfo.name", "riderInfo.email", "partnerInfo.name", "partnerInfo.email"].map(field => ({ [field]: { $regex: regex, $options: "i" } }));
    if (/^[a-f\d]{24}$/i.test(q)) matches.push({ _id: new Types.ObjectId(q) });
    pipeline.push({ $match: { $or: matches } });
  }
  pipeline.push({ $facet: { count: [{ $count: "total" }], rows: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * 20 }, { $limit: 20 }, ...(q ? [] : people()), rideProjection] } });
  return pipeline;
}
export async function rideList(filters: Filters): Promise<RidePage> {
  const [result] = await Ride.aggregate<{ rows: AdminRide[]; count: { total: number }[] }>(ridesPipeline(filters)).option({ maxTimeMS: 15000 });
  const total = result?.count[0]?.total || 0;
  return { rides: result?.rows || [], total, page: filters.page, pages: Math.max(1, Math.ceil(total / 20)) };
}
export async function rideDetail(id: string, now = new Date()) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new RideError("Trip not found.", 404);
  const [ride] = await Ride.aggregate<AdminRide>([{ $match: { _id: new Types.ObjectId(id) } }, { $set: { status: effectiveStatus(now) } }, ...people(), rideProjection]).option({ maxTimeMS: 10000 });
  if (!ride) throw new RideError("Trip not found.", 404);
  return ride;
}

const event = (title: string, at: unknown, kind = "rides", actor?: string) => ({ title, at, kind, actor: actor || "System" });
export function activityPipeline(filters: Filters, limit = 20): PipelineStage[] {
  const { now, start, kind, page } = filters;
  const eventFilter: PipelineStage.Match = { $match: { "events.at": { $type: "date", ...timeMatch(start, now) }, ...(kind === "all" ? {} : { "events.kind": kind }) } };
  const flatten: (PipelineStage.Unwind | PipelineStage.Match | PipelineStage.Project)[] = [{ $unwind: { path: "$events", includeArrayIndex: "eventIndex" } }, eventFilter, { $project: {
    _id: 0, id: { $concat: ["$source", ":", { $toString: "$_id" }, ":", { $toString: "$eventIndex" }] },
    kind: "$events.kind", title: "$events.title", at: "$events.at", actor: "$events.actor", reason: "$events.reason", subject: 1, rideId: 1, href: 1,
  } }];
  const reviewEvents = { $map: { input: { $ifNull: ["$reviewActivity", []] }, as: "review", in: {
    at: "$$review.at", kind: "reviews", actor: "$$review.actor", reason: "$$review.reason",
    title: { $concat: [{ $switch: { branches: [{ case: { $eq: ["$$review.kind", "partner"] }, then: "Partner application " }, { case: { $eq: ["$$review.kind", "identity"] }, then: "Identity check " }], default: "Vehicle " } }, "$$review.outcome"] },
  } } };
  return [
    { $project: { source: { $literal: "ride" }, rideId: { $toString: "$_id" }, subject: { $concat: ["$pickupLabel", " → ", "$dropLabel"] }, events: [
      event("Ride requested", "$createdAt", "rides", "Rider"), event("Ride accepted", "$acceptedAt", "rides", "Partner"),
      event("Partner on the way", "$onWayAt", "rides", "Partner"), event("Partner arrived", "$arrivedAt", "rides", "Partner"), event("Pickup verified · Trip started", "$startedAt", "rides", "Partner"),
      event("Ride completed", "$completedAt", "rides", "Partner"), event("Ride cancelled", "$cancelledAt", "rides", "Rider or partner"),
      event("Request expired", { $cond: [{ $and: [{ $in: ["$status", ["pending", "expired"]] }, { $lte: ["$expiresAt", now] }] }, "$expiresAt", null] }),
      event("Checkout confirmed", "$checkoutConfirmedAt", "payments", "Rider"), event("Online payment received", "$paidAt", "payments", "Payment provider"),
    ] } }, ...flatten,
    { $unionWith: { coll: User.collection.name, pipeline: [
      { $project: { source: { $literal: "account" }, subject: "$name", href: { $cond: [{ $eq: ["$role", "partner"] }, { $concat: ["/admin/reviews/partner/", { $toString: "$_id" }] }, null] }, events: { $concatArrays: [[event("Account created", "$createdAt", "accounts", "Account holder")], reviewEvents] } } }, ...flatten,
    ] } },
    { $unionWith: { coll: Vehicle.collection.name, pipeline: [
      { $project: { source: { $literal: "vehicle" }, subject: { $concat: ["$model", " · ", "$number"] }, href: { $concat: ["/admin/reviews/vehicle/", { $toString: "$owner" }] }, events: { $concatArrays: [
        [event("Vehicle review submitted", "$reviewSubmittedAt", "reviews", "Partner")], reviewEvents,
        { $cond: [{ $eq: [{ $size: { $ifNull: ["$reviewActivity", []] } }, 0] }, [{ at: "$reviewedAt", kind: "reviews", title: { $concat: ["Vehicle ", "$status"] }, actor: "Admin (historical record)" }], []] },
      ] } } }, ...flatten,
    ] } },
    { $facet: { count: [{ $count: "total" }], items: [{ $sort: { at: -1, id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }] } },
  ];
}
export async function activityList(filters: Filters, limit = 20): Promise<ActivityPage> {
  const [result] = await Ride.aggregate<{ items: ActivityPage["items"]; count: { total: number }[] }>(activityPipeline(filters, limit)).option({ maxTimeMS: 15000 });
  const total = result?.count[0]?.total || 0;
  return { items: result?.items || [], page: filters.page, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function overview(filters: Filters): Promise<OperationsOverview> {
  const { now, start } = filters;
  const trendDays = filters.range === "7" ? 7 : 30;
  const trendStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - trendDays + 1));
  const day = (field: string) => ({ $dateToString: { format: "%Y-%m-%d", date: field, timezone: "UTC" } });
  const [rideStats, accountStats, vehiclesPending, available, recent, activity] = await Promise.all([
    Ride.aggregate<{
      statuses: { _id: RideStatus; count: number }[]; active: { _id: RideStatus; count: number }[];
      online: { amount: number }[]; attention: { _id: string; count: number }[];
      requested: { _id: string; count: number }[]; completed: { _id: string; count: number }[];
    }>([{ $set: { status: effectiveStatus(now) } }, { $facet: {
      statuses: [{ $match: { createdAt: timeMatch(start, now) } }, { $group: { _id: "$status", count: { $sum: 1 } } }],
      active: [{ $match: { status: { $in: ["pending", "accepted"] } } }, { $group: { _id: "$status", count: { $sum: 1 } } }],
      online: [{ $match: { paymentStatus: "paid", paidAt: timeMatch(start, now) } }, { $group: { _id: null, amount: { $sum: "$paymentAmount" } } }],
      attention: [{ $match: { paymentStatus: { $in: ["pending", "refund_pending"] } } }, { $group: { _id: "$paymentStatus", count: { $sum: 1 } } }],
      requested: [{ $match: { createdAt: timeMatch(trendStart, now) } }, { $group: { _id: day("$createdAt"), count: { $sum: 1 } } }],
      completed: [{ $match: { completedAt: timeMatch(trendStart, now) } }, { $group: { _id: day("$completedAt"), count: { $sum: 1 } } }],
    } }]).option({ maxTimeMS: 15000 }),
    User.aggregate<{ partners: { n: number }[]; riders: { n: number }[]; reviews: { n: number }[] }>([{ $facet: {
      partners: [{ $match: { role: "partner" } }, { $count: "n" }], riders: [{ $match: { role: "user" } }, { $count: "n" }],
      reviews: [{ $match: { role: "partner", $or: [{ partnerStatus: "pending", partnerOnboardingSteps: 3 }, { partnerStatus: "approved", videoKycStatus: { $in: ["pending", "in_progress"] } }] } }, { $count: "n" }],
    } }]).option({ maxTimeMS: 10000 }),
    Vehicle.aggregate<{ n: number }>([
      { $match: { status: "pending", pricingConfiguredAt: { $exists: true }, baseFare: { $exists: true }, pricePerKm: { $exists: true }, waitingCharge: { $exists: true } } },
      { $lookup: { from: User.collection.name, localField: "owner", foreignField: "_id", pipeline: [{ $match: { role: "partner", partnerStatus: "approved", videoKycStatus: "approved", partnerOnboardingSteps: { $gte: 6, $lt: 8 } } }, { $project: { _id: 1 } }], as: "ownerInfo" } },
      { $match: { "ownerInfo.0": { $exists: true } } }, { $group: { _id: "$owner" } }, { $count: "n" },
    ]).option({ maxTimeMS: 10000 }),
    User.aggregate<{ n: number }>([{ $match: availablePartnerFilter(now) }, { $lookup: { from: Vehicle.collection.name, localField: "_id", foreignField: "owner", pipeline: [{ $match: approvedVehicleFilter }, { $project: { _id: 1 } }], as: "vehicle" } }, { $match: { "vehicle.0": { $exists: true } } }, { $count: "n" }]).option({ maxTimeMS: 10000 }),
    rideList({ ...filters, page: 1, q: "", status: "all", vehicle: "all", payment: "all" }),
    activityList({ ...filters, page: 1, kind: "all" }, 6),
  ]);
  const stats = rideStats[0]; const accounts = accountStats[0];
  const count = (list: { _id: string; count: number }[] | undefined, key: string) => list?.find(item => item._id === key)?.count || 0;
  const waiting = count(stats?.active, "pending"), inProgress = count(stats?.active, "accepted");
  return {
    generatedAt: now.toISOString(), total: stats?.statuses.reduce((sum, item) => sum + item.count, 0) || 0,
    completed: count(stats?.statuses, "completed"), cancelled: count(stats?.statuses, "cancelled"), expired: count(stats?.statuses, "expired"),
    active: waiting + inProgress, waiting, inProgress, collectedOnline: stats?.online[0]?.amount || 0,
    availablePartners: available[0]?.n || 0, totalPartners: accounts?.partners[0]?.n || 0, totalRiders: accounts?.riders[0]?.n || 0,
    pendingPayments: count(stats?.attention, "pending"), pendingRefunds: count(stats?.attention, "refund_pending"), pendingReviews: (accounts?.reviews[0]?.n || 0) + (vehiclesPending[0]?.n || 0),
    statuses: (stats?.statuses || []).map(item => ({ status: item._id, count: item.count })),
    trend: Array.from({ length: trendDays }, (_, index) => { const date = new Date(trendStart); date.setUTCDate(date.getUTCDate() + index); const day = date.toISOString().slice(0, 10); return { day, requested: count(stats?.requested, day), completed: count(stats?.completed, day) }; }),
    recentRides: recent.rides.slice(0, 5), activity: activity.items,
  };
}
