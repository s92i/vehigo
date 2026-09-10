import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import userReducer, { type UserProfile } from "@/redux/userSlice";
import Nav from "@/components/layout/Nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/features/auth/components/AuthModal", () => ({ default: () => null }));
afterEach(cleanup);
it("removes partner navigation tabs and links the profile action to the dedicated dashboard", () => {
  const partner: UserProfile = { id: "partner", name: "Test Partner", email: "partner@test.example", role: "partner", partnerOnboardingSteps: 8, partnerStatus: "approved", videoKycStatus: "approved", vehicleReviewStatus: "approved", rejectionReason: null, videoKycRejectionReason: null, vehicleReviewRejectionReason: null };
  const store = configureStore({ reducer: { user: userReducer }, preloadedState: { user: { userData: partner } } });
  render(<Provider store={store}><Nav /></Provider>);
  expect(screen.queryByRole("navigation", { name: "Primary navigation" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open navigation menu" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Open profile menu for Test Partner" }));
  expect(screen.getByRole("menuitem", { name: /Partner dashboard/ }).getAttribute("href")).toBe("/partner/dashboard");
  expect(screen.getByRole("menuitem", { name: /Trip history/ }).getAttribute("href")).toBe("/partner/trips");
});
