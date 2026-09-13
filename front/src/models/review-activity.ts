import { Schema } from "mongoose";

// Kept on the reviewed record so the decision and its history are one atomic write.
export const reviewActivitySchema = new Schema({
  kind: { type: String, enum: ["partner", "identity", "vehicle"], required: true },
  outcome: { type: String, enum: ["approved", "rejected"], required: true },
  at: { type: Date, required: true },
  actor: { type: String, required: true },
  reason: { type: String, maxlength: 500 },
}, { _id: false });
export type ReviewActivity = { kind: "partner" | "identity" | "vehicle"; outcome: "approved" | "rejected"; at: Date; actor: string; reason?: string };
