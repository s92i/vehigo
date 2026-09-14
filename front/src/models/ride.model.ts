import { Schema, model, models, deleteModel, type Model, type Types } from "mongoose";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import { MAX_CHAT_LENGTH, type ChatRole } from "@/features/rides/chat";
import type { JourneyStage } from "@/features/rides/journey";
import type { StoredArrival } from "@/features/rides/arrival";

export type StoredChatMessage = { id: string; role: ChatRole; text: string; createdAt: Date };

export interface IRide {
  _id: Types.ObjectId;
  rider: Types.ObjectId;
  partner?: Types.ObjectId;
  requestKey: string;
  vehicleType: VehicleType;
  pickup: { type: "Point"; coordinates: [number, number] };
  pickupLabel: string;
  drop: { type: "Point"; coordinates: [number, number] };
  dropLabel: string;
  contact: string;
  distanceKm: number;
  status: "pending" | "accepted" | "completed" | "cancelled" | "expired";
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  acceptedAt?: Date;
  journeyStage?: JourneyStage;
  onWayAt?: Date;
  arrivedAt?: Date;
  startedAt?: Date;
  pickupPinAttempts?: number;
  pickupPinAttemptedAt?: Date;
  driverLocation?: { position: [number, number]; accuracy: number; updatedAt: Date };
  pickupArrival?: StoredArrival;
  pickupArrivalRequestedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  vehicleModel?: string;
  vehicleNumber?: string;
  partnerName?: string;
  estimatedFare?: number;
  waitingCharge?: number;
  baseFare?: number;
  pricePerKm?: number;
  paymentMethod?: "cash" | "card";
  paymentStatus?: "unpaid" | "pending" | "paid" | "refund_pending" | "refunded";
  checkoutConfirmedAt?: Date;
  paymentAmount?: number;
  paymentAttempt?: string;
  paymentAttemptAt?: Date;
  stripeSessionId?: string;
  stripePaymentIntent?: string;
  stripeRefundId?: string;
  paidAt?: Date;
  chatMessages?: StoredChatMessage[];
  chatUserSentAt?: Date;
  chatPartnerSentAt?: Date;
  chatUserSuggestedAt?: Date;
  chatPartnerSuggestedAt?: Date;
}
const chatMessage = new Schema<StoredChatMessage>({
  id: { type: String, required: true },
  role: { type: String, enum: ["user", "partner"], required: true },
  text: { type: String, required: true, maxlength: MAX_CHAT_LENGTH },
  createdAt: { type: Date, required: true },
}, { _id: false });
const point = new Schema({ type: { type: String, enum: ["Point"], default: "Point" }, coordinates: { type: [Number], required: true } }, { _id: false });
const schema = new Schema<IRide>({
  rider: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  partner: { type: Schema.Types.ObjectId, ref: "User" },
  requestKey: { type: String, required: true },
  vehicleType: { type: String, enum: ["bike", "auto", "car", "loading", "truck"], required: true },
  pickup: { type: point, required: true }, pickupLabel: { type: String, required: true, maxlength: 300 },
  drop: { type: point, required: true }, dropLabel: { type: String, required: true, maxlength: 300 },
  contact: { type: String, required: true }, distanceKm: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["pending", "accepted", "completed", "cancelled", "expired"], default: "pending" },
  expiresAt: { type: Date, required: true },
  acceptedAt: Date, completedAt: Date, cancelledAt: Date,
  journeyStage: { type: String, enum: ["accepted", "on_way", "arrived", "in_progress"] },
  onWayAt: Date, arrivedAt: Date, startedAt: Date,
  pickupPinAttempts: { type: Number, min: 0 }, pickupPinAttemptedAt: Date,
  driverLocation: { type: new Schema({
    position: { type: [Number], required: true, validate: (value: number[]) => value.length === 2 && value.every(Number.isFinite) && Math.abs(value[0]) <= 90 && Math.abs(value[1]) <= 180 },
    accuracy: { type: Number, required: true, min: 0, validate: Number.isFinite },
    updatedAt: { type: Date, required: true },
  }, { _id: false }), default: undefined },
  vehicleModel: String, vehicleNumber: String, partnerName: String, estimatedFare: Number, waitingCharge: Number,
  pickupArrival: { type: new Schema({
    coordinates: { type: [[Number]], required: true }, distanceKm: { type: Number, required: true, min: 0 },
    durationMinutes: { type: Number, required: true, min: 0 }, sourcePosition: { type: [Number], required: true },
    sourceUpdatedAt: { type: Date, required: true }, calculatedAt: { type: Date, required: true },
  }, { _id: false }), default: undefined },
  pickupArrivalRequestedAt: Date,
  baseFare: Number, pricePerKm: Number,
  paymentMethod: { type: String, enum: ["cash", "card"] },
  paymentStatus: { type: String, enum: ["unpaid", "pending", "paid", "refund_pending", "refunded"] },
  checkoutConfirmedAt: Date, paymentAmount: Number, paymentAttempt: String, paymentAttemptAt: Date,
  stripeSessionId: String, stripePaymentIntent: String, stripeRefundId: String, paidAt: Date,
  chatMessages: { type: [chatMessage], default: undefined },
  chatUserSentAt: Date, chatPartnerSentAt: Date,
  chatUserSuggestedAt: Date, chatPartnerSuggestedAt: Date,
}, { timestamps: true });
schema.index({ pickup: "2dsphere", vehicleType: 1, status: 1 });
schema.index({ rider: 1, requestKey: 1 }, { unique: true });
// Database constraints arbitrate simultaneous clicks, tabs and server instances.
schema.index({ rider: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["pending", "accepted"] } }, name: "one_active_ride_per_rider" });
schema.index({ partner: 1 }, { unique: true, partialFilterExpression: { status: "accepted" }, name: "one_active_ride_per_partner" });
schema.index({ rider: 1, createdAt: -1 });
schema.index({ partner: 1, status: 1, _id: -1 });
// Next.js hot reload preserves Mongoose models. Reusing the pre-journey schema
// silently strips new fields from writes, making stage buttons appear inert.
// Bump this version whenever the Ride schema changes.
const schemaVersion = 3;
type RideModel = Model<IRide> & { vehigoSchemaVersion?: number };
const cached = models.Ride as RideModel | undefined;
if (cached && cached.vehigoSchemaVersion !== schemaVersion) deleteModel("Ride");
const Ride = (models.Ride as RideModel) || model<IRide>("Ride", schema) as RideModel;
Ride.vehigoSchemaVersion = schemaVersion;
export default Ride;
