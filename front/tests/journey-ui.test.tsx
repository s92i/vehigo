import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RideJourney from "@/features/rides/components/RideJourney";
import PartnerJourney from "@/features/rides/components/PartnerJourney";
import Checkout from "@/features/rides/components/Checkout";
import type { RideView } from "@/features/rides/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/features/rides/client", () => ({ rideApi: api }));
vi.mock("next/dynamic", () => ({ default: () => function Map() { return <div aria-label="Live trip map" />; } }));
const ride: RideView = { id: "a".repeat(24), status: "accepted", journeyStage: "accepted", pickup: { text: "Station", position: [36.3, 6.6] }, drop: { text: "Airport", position: [36.4, 6.7] }, vehicleType: "car", distanceKm: 12, expiresAt: "2026-09-10T12:00:00Z", pickupPin: "012345" };
beforeEach(() => { api.mockReset(); api.mockResolvedValue({ onlineAvailable: false }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("rider journey", () => {
  it("shows the PIN until pickup, then replaces it with journey progress", () => {
    const { rerender } = render(<RideJourney ride={ride} />);
    expect(screen.getByLabelText("Pickup PIN: 0 1 2 3 4 5")).toBeTruthy();
    expect(screen.getByText("Waiting for your driver’s GPS location")).toBeTruthy();
    rerender(<RideJourney ride={{ ...ride, journeyStage: "in_progress" }} />);
    expect(screen.queryByText("012345")).toBeNull();
    expect(screen.getByRole("heading", { name: "Trip in progress" })).toBeTruthy();
    rerender(<RideJourney ride={{ ...ride, status: "completed" }} />);
    expect(screen.queryByRole("region", { name: "Your journey" })).toBeNull();
  });
  it("marks a stopped GPS feed stale even when no new trip responses arrive", async () => {
    vi.useFakeTimers();
    render(<RideJourney ride={{ ...ride, driverLocation: { position: [36.3, 6.6], accuracy: 12, updatedAt: new Date().toISOString() } }} />);
    expect(screen.getByText("Live driver location")).toBeTruthy();
    await act(async () => vi.advanceTimersByTimeAsync(50000));
    expect(screen.getByText("Location updates paused · Showing last known position")).toBeTruthy();
  });
  it("does not label a low-accuracy GPS position as precise live tracking", () => {
    render(<RideJourney ride={{ ...ride, driverLocation: { position: [36.3, 6.6], accuracy: 900, updatedAt: new Date().toISOString() } }} />);
    expect(screen.getByText("Approximate driver location · GPS accuracy is low")).toBeTruthy();
  });
  it("uses server-reported location age when the rider device clock differs", async () => {
    vi.useFakeTimers();
    render(<RideJourney ride={{ ...ride, driverLocation: { position: [36.3, 6.6], accuracy: 12, updatedAt: new Date(Date.now() - 3600000).toISOString(), ageMs: 1000 } }} />);
    expect(screen.getByText("Live driver location")).toBeTruthy();
    await act(async () => vi.advanceTimersByTimeAsync(50000));
    expect(screen.getByText("Location updates paused · Showing last known position")).toBeTruthy();
  });
  it("removes cancellation from checkout once the pickup PIN is verified", async () => {
    render(<Checkout ride={{ ...ride, journeyStage: "in_progress", checkoutConfirmedAt: new Date().toISOString(), paymentMethod: "cash" }} onChange={vi.fn()} />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
  });
});

describe("partner journey", () => {
  it("offers only the next stage, requires six PIN digits, and never shows the rider’s code", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<PartnerJourney ride={ride} busy={false} onAction={onAction} />);
    await act(async () => {});
    expect(screen.queryByText("012345")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "On my way" }));
    expect(onAction).toHaveBeenCalledWith("on_way");
    rerender(<PartnerJourney ride={{ ...ride, journeyStage: "on_way" }} busy={false} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: "I’ve arrived" }));
    expect(onAction).toHaveBeenCalledWith("arrive");
    rerender(<PartnerJourney ride={{ ...ride, journeyStage: "arrived" }} busy={false} onAction={onAction} />);
    const start = screen.getByRole("button", { name: "Verify PIN & start trip" });
    expect(start.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Rider’s six-digit pickup PIN"), { target: { value: "012345" } });
    fireEvent.click(start);
    expect(onAction).toHaveBeenCalledWith("start", "012345");
    rerender(<PartnerJourney ride={{ ...ride, journeyStage: "in_progress" }} busy={false} onAction={onAction} />);
    expect(screen.queryByRole("button", { name: "Cancel trip" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Complete trip" }));
    expect(onAction).toHaveBeenCalledWith("complete");
  });
  it("publishes real GPS samples and stops when the assigned trip unmounts", async () => {
    vi.useFakeTimers();
    const getCurrentPosition = vi.fn((resolve: (position: unknown) => void) => resolve({ coords: { latitude: 36.3, longitude: 6.6, accuracy: 12 }, timestamp: Date.now() }));
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    const { unmount } = render(<PartnerJourney ride={ride} busy={false} onAction={vi.fn()} />);
    await act(async () => {});
    expect(api).toHaveBeenCalledWith(`/api/rides/${ride.id}/location`, { position: [36.3, 6.6], accuracy: 12, capturedAt: expect.any(Number), sentAt: expect.any(Number) }, "PATCH", expect.any(AbortSignal));
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    expect(api).toHaveBeenCalledTimes(2);
    unmount();
    await act(async () => vi.advanceTimersByTimeAsync(16000));
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("does not publish a late GPS callback after the trip ends", async () => {
    let resolve!: (position: unknown) => void;
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (callback: typeof resolve) => { resolve = callback; } } });
    const { unmount } = render(<PartnerJourney ride={ride} busy={false} onAction={vi.fn()} />);
    unmount();
    await act(async () => resolve({ coords: { latitude: 36.3, longitude: 6.6, accuracy: 12 }, timestamp: Date.now() }));
    expect(api).not.toHaveBeenCalled();
  });
  it.each([
    [1, "Location permission is blocked"],
    [2, "Your device couldn’t determine its location"],
    [3, "Finding your location timed out"],
  ])("explains GPS error %i and still allows On my way", async (code, message) => {
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_resolve: unknown, reject: (error: { code: number }) => void) => reject({ code }) } });
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(<PartnerJourney ride={ride} busy={false} onAction={onAction} />);
    await act(async () => {});
    expect(screen.getByRole("status").textContent).toContain(message);
    if (code !== 1) expect(screen.getByRole("status").textContent).not.toContain("permission");
    fireEvent.click(screen.getByRole("button", { name: "On my way" }));
    expect(onAction).toHaveBeenCalledWith("on_way");
  });
  it("shows a stage error next to the action button", async () => {
    render(<PartnerJourney ride={ride} busy={false} onAction={vi.fn()} actionError="This trip has already changed. Refresh to see its status." />);
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toContain("This trip has already changed");
  });
});
