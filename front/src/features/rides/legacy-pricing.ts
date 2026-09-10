import type { Types } from "mongoose";
import Vehicle from "@/models/vehicle.model";
import { approvedVehicleFilter } from "./policy";

/**
 * The USD rollout changed pricing displays and writes but left existing INR
 * markers behind. Reconcile only approved, configured legacy listings with
 * valid fares. This is a metadata migration, not an exchange-rate conversion:
 * preserve the fare amounts, approval record and timestamps already shown.
 */
export async function normalizeLegacyVehiclePricing(owner: Types.ObjectId) {
  return Vehicle.updateOne({
    owner,
    ...approvedVehicleFilter,
    pricingCurrency: "INR",
    pricingConfiguredAt: { $type: "date" },
  }, { $set: { pricingCurrency: "USD" } }, { runValidators: true, timestamps: false });
}
