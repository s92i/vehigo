import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { formatDuration, parseDrivingRoute, readPosition } from "@/features/user/trip";
import VehicleResults from "@/features/user/components/VehicleResults";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const nearbyCar = { id: "a", type: "car", model: "City Car", baseFare: 20, pricePerKm: 2, waitingCharge: 1, currency: "USD", pickupDistanceKm: 1.2 };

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
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book?vehicle=car" />);
    expect(await screen.findByText("No nearby car vehicles")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change vehicle type" }).getAttribute("href")).toBe("/user/book?vehicle=car#vehicle");
  });
  it("allows retry after a service failure", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [] }) });
    vi.stubGlobal("fetch", fetch);
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No nearby car vehicles")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("compares real fare estimates and shows pickup distance without claiming a reservation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [
      nearbyCar,
      { ...nearbyCar, id: "b", model: "Economy Car", baseFare: 30, pricePerKm: 1, waitingCharge: 0, pickupDistanceKm: 2.3 },
    ] }) }));
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book" />);
    expect(await screen.findByText("$115.00")).toBeTruthy();
    expect(screen.getByText("$190.00")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map(node => node.textContent)).toEqual(["Economy Car", "City Car"]);
    expect(screen.getByText(/confirmed when a partner accepts/)).toBeTruthy();
    expect(screen.getByText("1.2 km from pickup")).toBeTruthy();
  });
  it("posts pickup coordinates and refreshes current availability", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [nearbyCar] }) });
    vi.stubGlobal("fetch", fetch);
    render(<VehicleResults type="car" pickupPosition={[0, 6.6]} distanceKm={10} editHref="/user/book" />);
    await screen.findByText("City Car");
    expect(fetch).toHaveBeenCalledWith("/api/vehicles/nearby", expect.objectContaining({
      method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ latitude: 0, longitude: 6.6, vehicleType: "car" }),
    }));
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [] }) });
    fireEvent.click(screen.getByRole("button", { name: "Refresh nearby vehicles" }));
    expect(screen.queryByText("City Car")).toBeNull();
    expect(await screen.findByText("No nearby car vehicles")).toBeTruthy();
  });
  it("shows vehicles before the route and updates fares without repeating the nearby search", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [nearbyCar] }) });
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} editHref="/user/book" />);
    expect(await screen.findByText("Route needed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Book" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByText("$190.00")).toBeNull();
    rerender(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book" />);
    expect(screen.getByText("$190.00")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("shows a partner photo, registration and dollar rates, with a fallback if the photo fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vehicles: [{ ...nearbyCar, number: "MH12AB1234", imageUrl: "/api/vehicles/a/image" }] }) }));
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={10} editHref="/user/book" />);
    const photo = await screen.findByRole("img", { name: "City Car" });
    expect(photo.getAttribute("src")).toBe("/api/vehicles/a/image");
    expect(screen.getByText("MH12AB1234")).toBeTruthy();
    expect(screen.getByText("$2.00")).toBeTruthy();
    expect(screen.getByText("$40.00")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Book a car trip" }).getAttribute("href")).toBe("#trip-request");
    fireEvent.error(photo);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Photo coming soon")).toBeTruthy();
  });
  it("cancels a stale pickup search and ignores its late response", async () => {
    let resolveOld!: (response: unknown) => void;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [] }) });
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book" />);
    const oldSignal = fetch.mock.calls[0][1].signal;
    rerender(<VehicleResults type="car" pickupPosition={[36.4, 6.7]} distanceKm={85} editHref="/user/book" />);
    expect(oldSignal.aborted).toBe(true);
    expect(await screen.findByText("No nearby car vehicles")).toBeTruthy();
    await act(async () => { resolveOld({ ok: true, json: async () => ({ vehicles: [nearbyCar] }) }); });
    expect(screen.queryByText("City Car")).toBeNull();
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ latitude: 36.4, longitude: 6.7, vehicleType: "car" });
  });
  it("clears results when the selected category changes", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [nearbyCar] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vehicles: [] }) });
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} editHref="/user/book" />);
    await screen.findByText("City Car");
    rerender(<VehicleResults type="bike" pickupPosition={[36.3, 6.6]} editHref="/user/book" />);
    expect(screen.queryByText("City Car")).toBeNull();
    expect(await screen.findByText("No nearby bike vehicles")).toBeTruthy();
    expect(JSON.parse(fetch.mock.calls[1][1].body).vehicleType).toBe("bike");
  });
  it.each([null, {}, { vehicles: [null] }, { vehicles: [{ ...nearbyCar, baseFare: null }] }, { vehicles: [{ ...nearbyCar, type: "bike" }] }])("rejects malformed or mismatched results: %j", async data => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => data }));
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} distanceKm={85} editHref="/user/book" />);
    expect(await screen.findByText("Unable to load nearby vehicles")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });
  it("explains expired sessions", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} editHref="/user/book" />);
    expect(await screen.findByText(/Your session has expired/)).toBeTruthy();
  });
  it("times out a stalled search and offers a retry", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));
    render(<VehicleResults type="car" pickupPosition={[36.3, 6.6]} editHref="/user/book" />);
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(screen.getByText("The search took too long. Please try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
