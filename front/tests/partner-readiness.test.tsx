import { describe, expect, it } from "vitest";
import { partnerReadinessIssue } from "@/features/rides/policy";

const partner = { partnerStatus: "approved", videoKycStatus: "approved" };
const vehicle = { status: "approved", isActive: true, pricingCurrency: "USD", baseFare: 40, pricePerKm: 12, waitingCharge: 1 };

describe("partner availability readiness", () => {
  it("allows a fully approved listing with valid USD fares", () => {
    expect(partnerReadinessIssue(partner, vehicle)).toBeNull();
  });
  it.each([
    [{ partnerStatus: "pending" }, vehicle, "partner application"],
    [{ videoKycStatus: "pending" }, vehicle, "video identity verification"],
    [{}, null, "Add a vehicle"],
    [{}, { ...vehicle, status: "pending" }, "awaiting approval"],
    [{}, { ...vehicle, isActive: false }, "listing is inactive"],
    [{}, { ...vehicle, baseFare: undefined }, "saved fares are incomplete"],
    [{}, { ...vehicle, pricePerKm: 0 }, "saved fares are incomplete"],
    [{}, { ...vehicle, waitingCharge: -1 }, "saved fares are incomplete"],
    [{}, { ...vehicle, pricingCurrency: "INR" }, "legacy currency marker"],
    [{}, { ...vehicle, pricingCurrency: "EUR" }, "currency is unsupported"],
  ])("explains the specific blocker for %j / %j", (patch, listing, reason) => {
    expect(partnerReadinessIssue({ ...partner, ...patch }, listing)).toContain(reason);
  });
});
