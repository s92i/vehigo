import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TripHistory from "@/features/rides/components/TripHistory";
import TripExperience from "@/features/rides/components/TripExperience";
import RiderRequest from "@/features/rides/components/RiderRequest";
import FlowSteps from "@/features/user/components/FlowSteps";
import type { RideView } from "@/features/rides/types";
import type { BookingDraft } from "@/features/user/booking";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/features/rides/client", () => ({ rideApi: api }));
const trip: BookingDraft = { vehicle: "car", mobile: "+213555123456", pickup: { text: "City centre", position: [36.3, 6.6] }, drop: { text: "Airport", position: [36.4, 6.7] } };
const completed: RideView = { id: "a".repeat(24), vehicleType: "car", pickup: trip.pickup, drop: trip.drop, status: "completed", expiresAt: "2026-09-10T12:00:00Z", completedAt: "2026-09-10T12:30:00Z", distanceKm: 12.5, estimatedFare: 45, partnerName: "Test Partner", vehicleModel: "City Car", vehicleNumber: "MH12AB1234" };
beforeEach(() => api.mockReset());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("trip history", () => {
  it("lists saved partner trips, paginates and filters without showing rider phone numbers", async () => {
    api.mockResolvedValueOnce({ rides: [completed], nextCursor: completed.id })
      .mockResolvedValueOnce({ rides: [{ ...completed, id: "b".repeat(24), pickup: { ...trip.pickup, text: "Station" } }], nextCursor: null })
      .mockResolvedValueOnce({ rides: [], nextCursor: null });
    render(<TripHistory role="partner" />);
    expect(await screen.findByText("City centre")).toBeTruthy();
    expect(screen.getByText("$45.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load more trips" }));
    expect(await screen.findByText("Station")).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(api.mock.calls[1][0]).toContain(`cursor=${completed.id}`);
    fireEvent.click(screen.getByRole("button", { name: "Cancelled" }));
    expect(screen.queryByText("Station")).toBeNull();
    expect(await screen.findByText("No cancelled trips")).toBeTruthy();
    expect(api.mock.calls[2][0]).toBe("/api/partner/rides/history?status=cancelled");
    expect(screen.queryByRole("link", { name: /Call rider/ })).toBeNull();
  });
  it("recovers from failed history requests", async () => {
    api.mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValueOnce({ rides: [completed], nextCursor: null });
    render(<TripHistory role="user" />);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Connection lost"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("link", { name: "View trip" })).getAttribute("href")).toBe(`/user/trips/${completed.id}`);
  });
  it("ignores a late response after changing filters", async () => {
    let resolveOld!: (value: unknown) => void;
    api.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ rides: [], nextCursor: null });
    render(<TripHistory role="partner" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelled" }));
    expect(await screen.findByText("No cancelled trips")).toBeTruthy();
    await act(async () => { resolveOld({ rides: [completed], nextCursor: null }); });
    expect(screen.queryByText("City centre")).toBeNull();
  });
});

describe("final booking step", () => {
  it("shows three progress steps with exactly one current step", () => {
    const { rerender } = render(<FlowSteps step={1} />);
    for (const step of [1, 2, 3] as const) {
      rerender(<FlowSteps step={step} />);
      const nav = screen.getByRole("navigation", { name: "Booking progress" });
      expect(nav.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
      expect(nav.textContent).toContain("Your trip");
    }
  });
  it("transitions from accepted to completed and stops polling the completed trip", async () => {
    vi.useFakeTimers();
    api.mockResolvedValueOnce({ ride: { ...completed, status: "accepted" } }).mockImplementation((url?: string) => Promise.resolve(url?.endsWith("/checkout") ? { onlineAvailable: false } : { ride: completed }));
    render(<TripExperience id={completed.id} />);
    await act(async () => {});
    expect(screen.getByRole("heading", { name: "Partner assigned" })).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("heading", { name: "You’ve arrived." })).toBeTruthy();
    expect(screen.getByText("$45.00")).toBeTruthy();
    expect(screen.getByText("MH12AB1234")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
    expect(screen.getByRole("link", { name: "Book another trip" }).getAttribute("href")).toBe("/user/book");
    expect(api).toHaveBeenCalledTimes(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(api).toHaveBeenCalledTimes(3);
    expect(api.mock.calls[0][0]).toBe(`/api/rides/${completed.id}`);
  });
  it("restores a completed summary directly after a reload", async () => {
    api.mockResolvedValue({ ride: completed });
    render(<TripExperience id={completed.id} />);
    expect(await screen.findByRole("heading", { name: "You’ve arrived." })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Booking progress" }).querySelector('[aria-current="step"]')?.textContent).toBe("Your trip");
  });
  it("keeps checkout available if a new trip finishes before a payment choice was saved", async () => {
    api.mockImplementation((url?: string) => Promise.resolve(url?.endsWith("/checkout") ? { onlineAvailable: false } : { ride: { ...completed, baseFare: 20 } }));
    render(<TripExperience id={completed.id} />);
    expect(await screen.findByRole("heading", { name: "Checkout" })).toBeTruthy();
    expect(screen.getByText("Cash due to partner")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
  });
  it("allows a new booking when the latest historical trip is completed", async () => {
    api.mockResolvedValue({ rides: [completed] });
    render(<RiderRequest trip={trip} routeReady />);
    const button = await screen.findByRole("button", { name: "Request trip" });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText("You’ve arrived.")).toBeNull();
  });
  it("hands a submitted request to the final step", async () => {
    const onBooked = vi.fn();
    api.mockResolvedValueOnce({ rides: [] }).mockResolvedValueOnce({ ride: { ...completed, status: "pending" } });
    render(<RiderRequest trip={trip} routeReady onBooked={onBooked} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Request trip" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Request trip" }));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ id: completed.id, status: "pending" })));
  });
  it("shows cancellation without falsely completing the journey", async () => {
    api.mockResolvedValue({ ride: { ...completed, status: "cancelled" } });
    render(<TripExperience id={completed.id} />);
    expect(await screen.findByText("Trip cancelled")).toBeTruthy();
    expect(screen.queryByText("You’ve arrived.")).toBeNull();
    expect(screen.getByRole("link", { name: "Plan another trip" })).toBeTruthy();
  });
});
