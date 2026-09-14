import { Schema, model, models } from "mongoose";
const schema = new Schema({
  _id: { type: String, required: true },
  purpose: { type: String, enum: ["signup", "login", "recovery"], required: true },
  channel: { type: String, enum: ["email", "whatsapp"], required: true },
  messageId: String,
  email: { type: String, required: true },
  destination: { type: String, required: true },
  name: String,
  role: { type: String, enum: ["user", "partner"] },
  password: { type: String, select: false },
  userId: Schema.Types.ObjectId,
  sessionVersion: Number,
  codeHash: { type: String, select: false },
  attempts: { type: Number, default: 0 },
  ready: { type: Boolean, default: false },
  consumed: { type: Boolean, default: false },
  sentAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  deleteAt: { type: Date, required: true },
});
schema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });
export const AuthChallenge = models.AuthChallenge || model("AuthChallenge", schema);
const limitSchema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
});
limitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthRateLimit = models.AuthRateLimit || model("AuthRateLimit", limitSchema);
