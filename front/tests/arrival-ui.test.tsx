import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RideJourney from "@/features/rides/components/RideJourney";
import type { RideView } from "@/features/rides/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/features/rides/client", () => ({ rideApi: api }));
vi.mock("next/dynamic", () => ({ default: () => function Map({ route }: { route?: unknown }) { return <div aria-label="Live trip map">{route ? "Road route shown" : "Driver marker shown"}</div>; } }));
const estimate = { status: "ready", route: { durationMinutes: 4, distanceKm: 1.8, coordinates: [[36.31, 6.61], [36.3, 6.6]] }, validForMs: 35000 };
const trip = (): RideView => ({ id: "a".repeat(24), status: "accepted", journeyStage: "on_way", vehicleType: "car", distanceKm: 12, pickup: { text: "Station", position: [36.3, 6.6] }, drop: { text: "Airport", position: [36.4, 6.7] }, expiresAt: new Date().toISOString(), driverLocation: { position: [36.31, 6.61], accuracy: 12, updatedAt: new Date().toISOString(), ageMs: 0 } });
beforeEach(() => { api.mockReset(); api.mockResolvedValue(estimate); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("pickup arrival display", () => {
  it("shows road time, arrival clock time and route, then refreshes with a shorter ETA", async () => {
    vi.useFakeTimers();
    render(<RideJourney ride={trip()} />);
    await act(async () => {});
    expect(screen.getByText("About 4 min")).toBeTruthy();
    expect(screen.getByText(/Around /)).toBeTruthy();
    expect(screen.getByText("1.8 km by road to pickup")).toBeTruthy();
    expect(screen.getByText("Road route shown")).toBeTruthy();
    expect(screen.getByText(/Does not include live traffic/)).toBeTruthy();
    api.mockResolvedValue({ ...estimate, route: { ...estimate.route, durationMinutes: 2, distanceKm: 0.8 } });
    await act(async () => vi.advanceTimersByTimeAsync(20000));
    expect(screen.getByText("About 2 min")).toBeTruthy();
    expect(screen.getByText("800 m by road to pickup")).toBeTruthy();
  });
  it("hides the ETA and road route when GPS stops, then resumes with fresh GPS", async () => {
    vi.useFakeTimers();
    const ride = trip();
    const { rerender } = render(<RideJourney ride={ride} />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(50000));
    expect(screen.getByText("Arrival estimate paused")).toBeTruthy();
    expect(screen.getByText("Location updates paused · Showing last known position")).toBeTruthy();
    expect(screen.queryByText("About 4 min")).toBeNull();
    expect(screen.queryByText("Road route shown")).toBeNull();
    const calls = api.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(20000));
    expect(api).toHaveBeenCalledTimes(calls);
    rerender(<RideJourney ride={{ ...ride, driverLocation: { ...ride.driverLocation!, updatedAt: new Date().toISOString(), ageMs: 0 } }} />);
    await act(async () => {});
    expect(screen.getByText("About 4 min")).toBeTruthy();
  });
  it("keeps tracking visible when routing fails and supports retry", async () => {
    api.mockRejectedValueOnce(new Error("offline"));
    render(<RideJourney ride={trip()} />);
    expect(await screen.findByText("Arrival estimate unavailable")).toBeTruthy();
    expect(screen.getByText("Live driver location")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry arrival estimate" }));
    expect(await screen.findByText("About 4 min")).toBeTruthy();
  });
  it("waits for precise GPS and for the driver to head out", async () => {
    const ride = trip();
    const { rerender } = render(<RideJourney ride={{ ...ride, journeyStage: "accepted" }} />);
    expect(screen.getByText("Waiting for your driver to head out")).toBeTruthy();
    rerender(<RideJourney ride={{ ...ride, driverLocation: { ...ride.driverLocation!, accuracy: 900 } }} />);
    await act(async () => {});
    expect(screen.getByText("Waiting for a more accurate location")).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
  it("ignores a late routing response after arrival and removes the ETA once the trip starts", async () => {
    let resolve!: (data: unknown) => void;
    api.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const ride = trip();
    const { rerender } = render(<RideJourney ride={ride} />);
    rerender(<RideJourney ride={{ ...ride, journeyStage: "arrived" }} />);
    await act(async () => resolve(estimate));
    expect(screen.getByText("Your driver is at pickup")).toBeTruthy();
    expect(screen.queryByText("About 4 min")).toBeNull();
    rerender(<RideJourney ride={{ ...ride, journeyStage: "in_progress" }} />);
    expect(screen.queryByLabelText("Pickup arrival estimate")).toBeNull();
  });
  it("expires an old estimate even if subsequent routing calls never respond", async () => {
    vi.useFakeTimers();
    api.mockResolvedValueOnce(estimate).mockImplementation(() => new Promise(() => {}));
    render(<RideJourney ride={trip()} />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(40000));
    expect(screen.queryByText("About 4 min")).toBeNull();
    expect(screen.getByText("Live driver location")).toBeTruthy();
  });
});
