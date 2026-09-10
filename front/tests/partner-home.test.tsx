import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import userReducer, { setUserData, type UserProfile } from "@/redux/userSlice";
import PartnerDashboard from "@/features/partner/components/PartnerDashboard";
import { isPartnerReady } from "@/features/partner/partner-progress";
import type { PricingDetailsResponse } from "@/features/partner/onboarding/types";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("axios", () => ({ default: { get: mocks.get } }));
vi.mock("@/features/rides/components/PartnerOperations", () => ({ default: () => <section aria-label="Partner operations" /> }));
vi.mock("@/features/partner/onboarding/components/PricingForm", () => ({ default: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="Vehicle pricing" /> : null }));

const partner: UserProfile = {
  id: "test-partner", name: "Morgan Partner", email: "partner@example.test", role: "partner",
  partnerOnboardingSteps: 8, partnerStatus: "approved", rejectionReason: null,
  videoKycStatus: "approved", videoKycRejectionReason: null,
  vehicleReviewStatus: "approved", vehicleReviewRejectionReason: null,
};
const details: PricingDetailsResponse = {
  vehicle: { type: "car", model: "Maruti Suzuki Dzire", number: "KA01AB1234" },
  isActive: true,
  pricing: { baseFare: 25, pricePerKm: 2.5, waitingCharge: 0, currency: "USD", configuredAt: null },
  vehicleReview: { status: "approved", rejectionReason: null },
};

function mount(user = partner) {
  const store = configureStore({ reducer: { user: userReducer }, preloadedState: { user: { userData: user } } });
  const result = render(<Provider store={store}><PartnerDashboard /></Provider>);
  return { ...result, store };
}

beforeEach(() => { mocks.get.mockReset(); mocks.get.mockResolvedValue({ data: details }); });
afterEach(cleanup);

describe("partner home", () => {
  it("requires all eight stages and every approval for a partner", () => {
    expect(isPartnerReady(partner)).toBe(true);
    for (let step = 0; step < 8; step++) expect(isPartnerReady({ ...partner, partnerOnboardingSteps: step })).toBe(false);
    for (const status of ["pending", "rejected"] as const) {
      expect(isPartnerReady({ ...partner, partnerStatus: status })).toBe(false);
      expect(isPartnerReady({ ...partner, videoKycStatus: status })).toBe(false);
      expect(isPartnerReady({ ...partner, vehicleReviewStatus: status })).toBe(false);
    }
    expect(isPartnerReady({ ...partner, role: "user" })).toBe(false);
    expect(isPartnerReady({ ...partner, role: "admin" })).toBe(false);
  });

  it("shows saved vehicle data in dollars even with a legacy currency code", async () => {
    mocks.get.mockResolvedValue({ data: { ...details, pricing: { ...details.pricing, currency: "INR" } } });
    mount();
    expect(screen.getByRole("heading", { name: /Welcome back, Morgan/ })).toBeTruthy();
    expect(await screen.findByText("Maruti Suzuki Dzire")).toBeTruthy();
    expect(screen.getByText("KA01AB1234")).toBeTruthy();
    expect(screen.getByText("$0.00")).toBeTruthy();
    expect(screen.getByText("$25.00")).toBeTruthy();
    expect(screen.getByText("$2.50")).toBeTruthy();
    expect(screen.getByText("USD")).toBeTruthy();
    expect(screen.queryByText(/₹|INR/)).toBeNull();
    expect(screen.getByText("Live listing")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Partner onboarding" })).toBeNull();
    expect(screen.getByRole("link", { name: "Manage vehicle" }).getAttribute("href")).toBe("/partner/onboarding/vehicle");
    fireEvent.click(screen.getByRole("button", { name: "Edit pricing" }));
    expect(screen.getByRole("dialog", { name: "Vehicle pricing" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Payout details/ }).getAttribute("href")).toBe("/partner/onboarding/bank");
  });

  it("preserves onboarding for a partner awaiting final validation", () => {
    mount({ ...partner, partnerOnboardingSteps: 6, vehicleReviewStatus: "pending" });
    expect(screen.getByRole("heading", { name: "Partner onboarding" })).toBeTruthy();
    expect(screen.queryByText("YOUR PARTNER HOME")).toBeNull();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("can open the completed record and return home", async () => {
    mount();
    await screen.findByText("Maruti Suzuki Dzire");
    fireEvent.click(screen.getByRole("button", { name: /Onboarding record/ }));
    expect(screen.getByRole("heading", { name: "Partner onboarding" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Back to partner home/ }));
    expect(screen.getByRole("heading", { name: /Welcome back, Morgan/ })).toBeTruthy();
    await screen.findByText("Maruti Suzuki Dzire");
  });

  it("returns to onboarding when an edit requires reapproval", async () => {
    const { store } = mount();
    await screen.findByText("Maruti Suzuki Dzire");
    const { act } = await import("@testing-library/react");
    act(() => { store.dispatch(setUserData({ ...partner, partnerOnboardingSteps: 6, vehicleReviewStatus: "pending" })); });
    expect(screen.getByRole("heading", { name: "Partner onboarding" })).toBeTruthy();
    expect(screen.queryByText("YOUR PARTNER HOME")).toBeNull();
  });

  it("does not claim an inactive listing is live", async () => {
    mocks.get.mockResolvedValue({ data: { ...details, isActive: false } });
    mount();
    expect(await screen.findByText("Listing inactive")).toBeTruthy();
    expect(screen.queryByText("Live listing")).toBeNull();
  });

  it("shows a loading state and lets a failed request be retried", async () => {
    mocks.get.mockRejectedValueOnce(new Error("Offline"));
    mount();
    expect(screen.getByRole("status").textContent).toContain("Loading your vehicle");
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Maruti Suzuki Dzire")).toBeTruthy();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2));
  });
});
