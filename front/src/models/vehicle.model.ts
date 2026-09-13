import mongoose from "mongoose";
import { reviewActivitySchema, type ReviewActivity } from "./review-activity";

type vehicleType = "bike" | "car" | "loading" | "truck" | "auto";

export interface IVehicle {
  owner: mongoose.Types.ObjectId;
  type: vehicleType;
  model: string;
  number: string;
  imageUrl?: string;
  imageObjectKey?: string;
  baseFare?: number;
  pricePerKm?: number;
  waitingCharge?: number;
  pricingCurrency?: "USD";
  pricingConfiguredAt?: Date;
  reviewSubmittedAt?: Date;
  reviewedAt?: Date;
  status: "approved" | "pending" | "rejected";
  rejectionReason?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  reviewActivity?: ReviewActivity[];
}

const hasAtMostTwoDecimalPlaces = (value: number) =>
  Math.abs(Math.round(value * 100) - value * 100) < 1e-8;

const currencyAmountValidation = {
  validator: hasAtMostTwoDecimalPlaces,
  message: "Pricing amounts can have at most two decimal places",
};

const vehicleSchema = new mongoose.Schema<IVehicle>(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    reviewActivity: { type: [reviewActivitySchema], default: undefined },
    type: {
      type: String,
      enum: ["bike", "car", "loading", "truck", "auto"],
      required: true,
    },
    number: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      unique: true,
    },
    model: {
      type: String,
      required: true,
      maxlength: 80,
      minlength: 2,
      trim: true,
    },
    imageUrl: String,
    imageObjectKey: String,
    baseFare: {
      type: Number,
      min: 20,
      max: 5000,
      validate: currencyAmountValidation,
    },
    pricePerKm: {
      type: Number,
      min: 1,
      max: 500,
      validate: currencyAmountValidation,
    },
    waitingCharge: {
      type: Number,
      min: 0,
      max: 100,
      validate: currencyAmountValidation,
    },
    pricingCurrency: {
      type: String,
      enum: ["USD"],
    },
    pricingConfiguredAt: Date,
    reviewSubmittedAt: Date,
    reviewedAt: Date,
    status: {
      type: String,
      enum: ["approved", "rejected", "pending"],
      default: "pending",
    },
    rejectionReason: String,
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

const Vehicle =
  mongoose.models.Vehicle || mongoose.model("Vehicle", vehicleSchema);

export default Vehicle;
