import mongoose from "mongoose";

export interface IPartnerBank {
  owner: mongoose.Types.ObjectId;
  accountHolder: string;
  accountNumber: string;
  swiftBic: string;
  status: "not_added" | "added" | "verified";
  createdAt: Date;
  updatedAt: Date;
}

const partnerBankSchema = new mongoose.Schema<IPartnerBank>(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    accountHolder: {
      type: String,
      required: true,
      maxlength: 100,
      minlength: 3,
      trim: true,
    },
    accountNumber: {
      type: String,
      required: true,
      maxlength: 34,
      minlength: 8,
      trim: true,
      uppercase: true,
      unique: true,
    },
    swiftBic: {
      type: String,
      required: true,
      match: /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/,
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: ["not_added", "added", "verified"],
      default: "not_added",
    },
  },
  { timestamps: true },
);

const PartnerBank =
  mongoose.models.PartnerBank ||
  mongoose.model("PartnerBank", partnerBankSchema);

export default PartnerBank;
