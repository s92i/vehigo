import mongoose from "mongoose";

const { model, models, Schema } = mongoose;

const pointSchema = new Schema({
  type: { type: String, enum: ["Point"], required: true },
  coordinates: {
    type: [Number],
    required: true,
    default: undefined,
    validate: {
      validator: (value) => value.length === 2 && value.every(Number.isFinite)
        && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90,
      message: "Coordinates must be [longitude, latitude] within valid ranges.",
    },
  },
}, { _id: false });

// Only update presence on existing frontend-owned users; never create users here.
const userSchema = new Schema({
  role: { type: String, enum: ["user", "partner", "admin"] },
  socketId: { type: String, default: null },
  isOnline: { type: Boolean, default: false },
  location: { type: pointSchema, default: undefined },
}, { timestamps: true, collection: "users", bufferCommands: false, autoIndex: false });

export default models.User || model("User", userSchema);
