import { Document, Model, model, models, Schema } from "mongoose";
import { reviewActivitySchema, type ReviewActivity } from "./review-activity";

export type VideoKycStatus =
  | "not_required"
  | "pending"
  | "in_progress"
  | "approved"
  | "rejected";

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  sessionVersion?: number;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  passwordResetRequestedAt?: Date;
  role: "user" | "partner" | "admin";
  isEmailVerified?: boolean;
  verifiedPhoneNumber?: string;
  preferredOtpChannel?: "email" | "whatsapp";
  otp?: string;
  otpExpiresAt?: Date;
  partnerOnboardingSteps: number;
  mobileNumber?: string;
  socketId: string | null;
  location?: {
    type: "Point";
    coordinates: [number, number];
  };
  isOnline: boolean;
  acceptingTrips: boolean;
  availableUntil?: Date;
  locationMode: "live" | "manual";
  locationLabel?: string;
  locationUpdatedAt?: Date;
  videoKycStatus: VideoKycStatus;
  videoKycRoomId?: string;
  videoKycRejectionReason?: string;
  partnerStatus: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
  reviewActivity?: ReviewActivity[];
}

const pointSchema = new Schema({
  type: { type: String, enum: ["Point"], required: true },
  coordinates: {
    type: [Number],
    required: true,
    default: undefined,
    validate: {
      validator: (value: number[]) => value.length === 2 && value.every(Number.isFinite)
        && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90,
      message: "Coordinates must be [longitude, latitude] within valid ranges.",
    },
  },
}, { _id: false });

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
    },
    password: {
      type: String,
    },
    sessionVersion: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String, select: false, index: true, sparse: true },
    passwordResetExpiresAt: { type: Date, select: false },
    passwordResetRequestedAt: { type: Date, select: false },
    role: {
      type: String,
      default: "user",
      enum: ["user", "partner", "admin"],
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    partnerOnboardingSteps: {
      type: Number,
      min: 0,
      max: 8,
      default: 0,
    },
    mobileNumber: {
      type: String,
      match: /^\+[1-9]\d{7,14}$/,
      trim: true,
    },
    // Authentication uses this verified destination, not editable payout details.
    verifiedPhoneNumber: { type: String, match: /^\+[1-9]\d{7,14}$/ },
    preferredOtpChannel: { type: String, enum: ["email", "whatsapp"] },
    partnerStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    videoKycStatus: {
      type: String,
      enum: ["not_required", "pending", "in_progress", "approved", "rejected"],
      default: "not_required",
    },
    videoKycRoomId: {
      type: String,
      trim: true,
    },
    videoKycRejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    otp: {
      type: String,
    },
    otpExpiresAt: {
      type: Date,
    },
    socketId: {
      type: String,
      default: null,
    },
    location: {
      type: pointSchema,
      default: undefined,
    },
    isOnline: {
      type: Boolean,
      default: false,
      index: true,
    },
    reviewActivity: { type: [reviewActivitySchema], default: undefined },
    acceptingTrips: { type: Boolean, default: false },
    availableUntil: Date,
    locationMode: { type: String, enum: ["live", "manual"], default: "live" },
    locationLabel: { type: String, maxlength: 300 },
    locationUpdatedAt: Date,
  },
  { timestamps: true },
);

userSchema.index({ location: "2dsphere" });

const User: Model<IUser> =
  (models.User as Model<IUser>) || model<IUser>("User", userSchema);

export default User;
