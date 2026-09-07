import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { formatDuration, parseDrivingRoute, readPosition } from "@/features/user/trip";
import VehicleResults from "@/features/user/components/VehicleResults";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("trip route validation", () => {
  it("rejects missing, blank, nonnumeric and out-of-range coordinates", () => {
    for (const query of ["", "pickuplat=&pickuplon=6", "pickuplat=NaN&pickuplon=6", "pickuplat=91&pickuplon=6", "pickuplat=36&pickuplon=-181"]) {
      expect(readPosition(new URLSearchParams(query), "pickup")).toBeNull();
    }
  });
  it("accepts zero coordinates and the supplied Constantine route", () => {
    expect(readPosition(new URLSearchParams("pickuplat=0&pickuplon=0"), "pickup")).toEqual([0, 0]);
    expect(readPosition(new URLSearchParams("pickuplat=36.3641642&pickuplon=6.6084281"), "pickup")).toEqual([36.3641642, 6.6084281]);
  });
  it("converts road geometry and units without substituting straight-line distance", () => {
    expect(parseDrivingRoute({ code: "Ok", routes: [{ distance: 85000, duration: 5400, geometry: { coordinates: [[6.6, 36.3], [6.8, 36.7]] } }] })).toEqual({ distanceKm: 85, durationMinutes: 90, coordinates: [[36.3, 6.6], [36.7, 6.8]] });
    for (const data of [null, {}, { code: "NoRoute", routes: [] }, { code: "Ok", routes: [{ distance: 5, duration: 1, geometry: { coordinates: [[6, 95], [7, 36]] } }] }]) {
      expect(() => parseDrivingRoute(data)).toThrow();
    }
  });
  it("rounds travel time without a 60-minute remainder", () => {
    expect(formatDuration(59.5)).toBe("1 hr");
    expect(formatDuration(90)).toBe("1 hr 30 min");
    expect(formatDuration(0.1)).toBe("1 min");
  });
});

describe("vehicle search results", () => {
  it("shows an honest empty state with a way to edit the trip", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [] }) }));
    render(<VehicleResults type="car" distanceKm={85} editHref="/user/book?vehicle=car" />);
    expect(await screen.findByText("No car listings yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change vehicle type" }).getAttribute("href")).toBe("/user/book?vehicle=car#vehicle");
  });
  it("allows retry after a service failure", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [] }) });
    vi.stubGlobal("fetch", fetch);
    render(<VehicleResults type="car" distanceKm={85} editHref="/user/book" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No car listings yet")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("compares real fare estimates and discloses unconfirmed availability", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [
      { id: "a", model: "City Car", baseFare: 20, pricePerKm: 2, waitingCharge: 1, currency: "USD" },
      { id: "b", model: "Economy Car", baseFare: 30, pricePerKm: 1, waitingCharge: 0, currency: "USD" },
    ] }) }));
    render(<VehicleResults type="car" distanceKm={85} editHref="/user/book" />);
    expect(await screen.findByText("$115.00")).toBeTruthy();
    expect(screen.getByText("$190.00")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map(node => node.textContent)).toEqual(["Economy Car", "City Car"]);
    expect(screen.getByText(/no vehicle has been reserved/)).toBeTruthy();
  });
});
