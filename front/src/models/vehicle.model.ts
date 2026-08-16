import mongoose from "mongoose";

type vehicleType = "bike" | "car" | "loading" | "truck" | "auto";

export interface IVehicle {
  owner: mongoose.Types.ObjectId;
  type: vehicleType;
  model: string;
  number: string;
  imageUrl?: string;
  baseFare?: number;
  pricePerKm?: number;
  waitingCharge?: number;
  status: "approved" | "pending" | "rejected";
  rejectionReason?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const vehicleSchema = new mongoose.Schema<IVehicle>(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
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
    baseFare: Number,
    pricePerKm: Number,
    waitingCharge: Number,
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
