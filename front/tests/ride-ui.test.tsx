import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PartnerOperations from "@/features/rides/components/PartnerOperations";
import RiderRequest from "@/features/rides/components/RiderRequest";
import type { PartnerFeed, RideView } from "@/features/rides/types";
import type { BookingDraft } from "@/features/user/booking";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/features/rides/client", () => ({ rideApi: api }));
const trip: BookingDraft = { vehicle: "bike", mobile: "+213555123456", pickup: { text: "Constantine", position: [36.3, 6.6] }, drop: { text: "Annaba", position: [36.9, 7.7] } };
const request: RideView = { id: "ride-1", vehicleType: "bike", pickup: trip.pickup, drop: trip.drop, status: "pending", expiresAt: new Date(Date.now() + 600000).toISOString(), distanceKm: 144.2 };
const offline: PartnerFeed = { availability: { enabled: false, online: false, mode: "manual", label: "Constantine", position: [36.3, 6.6], updatedAt: new Date().toISOString(), vehicleType: "bike", reason: "You’re offline." }, rides: [], active: null };

beforeEach(() => { api.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("partner trip operations", () => {
  it("applies the saved On my way stage even when GPS and the subsequent dashboard refresh fail", async () => {
    const active = { ...request, status: "accepted" as const, journeyStage: "accepted" as const };
    let changed = false;
    api.mockImplementation(async (url: string, body?: { action: string }) => {
      if (url.endsWith("/location")) throw new Error("Location is unavailable.");
      if (body?.action === "on_way") { changed = true; return { ride: { ...active, journeyStage: "on_way" } }; }
      if (url === "/api/partner/rides") {
        if (changed) throw new Error("Dashboard refresh failed.");
        return { ...offline, active };
      }
      return { ok: true };
    });
    render(<PartnerOperations />);
    fireEvent.click(await screen.findByRole("button", { name: "On my way" }));
    expect(await screen.findByRole("button", { name: "I’ve arrived" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "On my way" })).toBeNull();
    expect(api).toHaveBeenCalledWith("/api/rides/ride-1", { action: "on_way" });
  });
  it("shows the saved area and explicitly enables availability", async () => {
    api.mockResolvedValue(offline);
    render(<PartnerOperations />);
    expect(await screen.findByText("Constantine")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View location on map" }).getAttribute("href")).toContain("mlat=36.3&mlon=6.6");
    fireEvent.click(screen.getByRole("button", { name: "Go online" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/partner/availability", { action: "online", mode: "manual", label: "Constantine", position: [36.3, 6.6] }));
  });
  it("explains blocked GPS without claiming the partner is online", async () => {
    api.mockResolvedValue({ ...offline, availability: { ...offline.availability, mode: "live" } });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_success: unknown, failure: (error: { code: number }) => void) => failure({ code: 1 }) } });
    render(<PartnerOperations />);
    await screen.findByText("Constantine");
    fireEvent.click(screen.getByRole("button", { name: "Go online" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Location permission is blocked"));
    expect(api.mock.calls.filter(call => call[0] === "/api/partner/availability")).toHaveLength(0);
  });
  it("announces a new request after polling and reveals the assigned trip after acceptance", async () => {
    vi.useFakeTimers();
    let feed = { ...offline, availability: { ...offline.availability, online: true, enabled: true } };
    api.mockImplementation(async (url: string, body?: { action: string }) => {
      if (url === "/api/partner/rides") return feed;
      if (body?.action === "accept") feed = { ...feed, rides: [], active: { ...request, status: "accepted", contact: trip.mobile } };
      return { ok: true };
    });
    render(<PartnerOperations />);
    await act(async () => {});
    feed = { ...feed, rides: [{ ...request, pickupDistanceKm: 0.9, estimatedFare: 308.4 }] };
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("status").textContent).toContain("1 new nearby trip request");
    expect(screen.getByText("0.9 km from your location")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Accept trip" })); });
    expect(screen.getByRole("link", { name: /Call rider/ }).getAttribute("href")).toBe(`tel:${trip.mobile}`);
    expect(screen.getByRole("button", { name: "On my way" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Complete trip" })).toBeNull();
  });
});

describe("rider requests", () => {
  it("does not notify partners until the rider submits, then shows and cancels a saved request", async () => {
    api.mockImplementation(async (url: string, body?: { action: string }) => body
      ? { ride: { ...request, status: body.action === "cancel" ? "cancelled" : "pending" } }
      : { rides: [] });
    render(<RiderRequest trip={trip} routeReady />);
    const button = await screen.findByRole("button", { name: "Request trip" });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    expect(api.mock.calls.every(call => call.length === 1)).toBe(true);
    fireEvent.click(button);
    expect(await screen.findByText("Request sent · Waiting for a nearby partner")).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/api/rides", { ...trip, requestKey: expect.any(String) }, "POST");
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    expect(await screen.findByText("Trip cancelled")).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/api/rides/ride-1", { action: "cancel" });
  });
  it("restores an existing request after navigation and disallows duplicates", async () => {
    api.mockResolvedValue({ rides: [request] });
    render(<RiderRequest trip={trip} routeReady />);
    expect(await screen.findByText("Request sent · Waiting for a nearby partner")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Request trip" })).toBeNull();
  });
  it("requires a valid route before allowing submission", async () => {
    api.mockResolvedValue({ rides: [] });
    render(<RiderRequest trip={trip} routeReady={false} />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Request trip" }).hasAttribute("disabled")).toBe(true);
  });
});
