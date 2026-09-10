import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { bookingQuery, parsePlaces, readBooking, validateBooking, isContactValid } from "@/features/user/booking";
import BookingPage from "@/app/user/book/page";
import SearchPage from "@/app/user/search/page";

const mocks = vi.hoisted(() => ({ query: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mocks.query), useRouter: () => ({ push: mocks.push }) }));
vi.mock("next/dynamic", () => ({ default: () => () => <div>Route map</div> }));

const validQuery = "vehicle=car&mobile=5595433664&pickup=Constantine%2C+Constantine%2C+Algeria&drop=Skikda%2C+Algeria&pickuplat=36.3641642&pickuplon=6.6084281&droplat=36.7545115&droplon=6.8856255";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); mocks.query = ""; });

describe("booking draft", () => {
  it("round-trips a selected vehicle, contact and confirmed locations", () => {
    const trip = readBooking(new URLSearchParams(validQuery));
    expect(validateBooking(trip)).toEqual({});
    expect(trip.pickup.text).toBe("Constantine, Algeria");
    expect(readBooking(new URLSearchParams(bookingQuery(trip)))).toEqual(trip);
  });
  it("does not silently choose a car for a missing or invalid vehicle", () => {
    for (const vehicle of ["", "spaceship"]) {
      const params = new URLSearchParams(validQuery); params.set("vehicle", vehicle);
      expect(validateBooking(readBooking(params)).vehicle).toBeTruthy();
    }
  });
  it("requires selected locations, a valid number, and distinct stops", () => {
    const trip = readBooking(new URLSearchParams(validQuery));
    expect(validateBooking({ ...trip, pickup: { text: "Typed only", position: null } }).pickup).toBeTruthy();
    expect(validateBooking({ ...trip, drop: trip.pickup }).drop).toBeTruthy();
    expect(validateBooking({ ...trip, mobile: "123" }).mobile).toBeTruthy();
    expect(isContactValid("+213559543366")).toBe(true);
    expect(isContactValid("+0123456789")).toBe(false);
  });
  it("deduplicates address labels and rejects malformed geocoder results", () => {
    expect(parsePlaces({ features: [
      { properties: { name: "Constantine", city: "Constantine", country: "Algeria" }, geometry: { coordinates: [6.6, 36.3] } },
      { properties: { name: "Invalid" }, geometry: { coordinates: [6, 91] } },
    ] })).toEqual([{ id: "36.3,6.6:Constantine, Algeria", text: "Constantine, Algeria", position: [36.3, 6.6] }]);
  });
});

describe("booking and results continuity", () => {
  it("preserves drop-off and selection when pickup text is edited, but prevents submission", () => {
    mocks.query = validQuery + "&edit=1";
    render(<BookingPage />);
    fireEvent.change(screen.getByRole("combobox", { name: "Pickup" }), { target: { value: "New" } });
    expect((screen.getByRole("combobox", { name: "Drop-off" }) as HTMLInputElement).value).toBe("Skikda, Algeria");
    expect((screen.getByRole("radio", { name: "Car" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Update ride options" }));
    expect(screen.getByText("Select a pickup address from the suggestions.")).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("swaps confirmed locations without losing the vehicle or contact", () => {
    mocks.query = validQuery;
    render(<BookingPage />);
    fireEvent.click(screen.getByRole("button", { name: "Swap pickup and drop-off" }));
    expect((screen.getByRole("combobox", { name: "Pickup" }) as HTMLInputElement).value).toBe("Skikda, Algeria");
    fireEvent.click(screen.getByRole("button", { name: "See ride options" }));
    const url = new URL(mocks.push.mock.calls[0][0], "http://localhost");
    expect(url.searchParams.get("pickuplat")).toBe("36.7545115");
    expect(url.searchParams.get("vehicle")).toBe("car");
    expect(url.searchParams.get("mobile")).toBe("5595433664");
  });
  it("lets the user cancel an edit without applying unsaved changes", () => {
    mocks.query = validQuery + "&edit=1";
    render(<BookingPage />);
    fireEvent.click(screen.getByRole("radio", { name: "Truck" }));
    const cancel = screen.getByRole("link", { name: "Cancel changes" }).getAttribute("href")!;
    expect(new URL(cancel, "http://localhost").searchParams.get("vehicle")).toBe("car");
  });
  it("provides recovery if geolocation permission is denied", () => {
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_success: unknown, failure: (error: { code: number }) => void) => failure({ code: 1 }) } });
    render(<BookingPage />);
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByRole("alert").textContent).toContain("Location access was denied");
    expect((screen.getByRole("button", { name: "Use my location" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("shows the selected category on results without another vehicle picker", async () => {
    mocks.query = validQuery;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url === "/api/rides" ? { rides: [] } : url.startsWith("/api") ? { vehicles: [] } : { code: "Ok", routes: [{ distance: 70000, duration: 3800, geometry: { coordinates: [[6.6, 36.3], [6.8, 36.7]] } }] } })));
    render(<SearchPage />);
    expect(screen.getByRole("heading", { name: "Available" })).toBeTruthy();
    expect(screen.getByText(/Car rides near your pickup/)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "Car" })).toBeNull();
    await waitFor(() => expect(screen.getByText("No nearby car vehicles")).toBeTruthy());
    expect(screen.getByRole("link", { name: "Change" }).getAttribute("href")).toContain("vehicle=car");
  });
  it("searches near the pickup while routing is pending and keeps vehicles through a route retry", async () => {
    mocks.query = validQuery;
    let resolveRoute!: (response: unknown) => void;
    let routeAttempts = 0;
    const fetch = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/rides") return Promise.resolve({ ok: true, json: async () => ({ rides: [] }) });
      if (url === "/api/vehicles/nearby") return Promise.resolve({ ok: true, json: async () => ({ vehicles: [
        { id: "car", type: "car", model: "Nearby Car", baseFare: 20, pricePerKm: 2, waitingCharge: 0, currency: "USD", pickupDistanceKm: 1 },
      ] }) });
      if (++routeAttempts === 1) return new Promise(resolve => { resolveRoute = resolve; });
      return Promise.resolve({ ok: true, json: async () => ({ code: "Ok", routes: [{ distance: 70000, duration: 3800, geometry: { coordinates: [[6.6, 36.3], [6.8, 36.7]] } }] }) });
    });
    vi.stubGlobal("fetch", fetch);
    render(<SearchPage />);
    expect(await screen.findByText("Nearby Car")).toBeTruthy();
    expect(screen.getByText("Mapping your journey")).toBeTruthy();
    expect(screen.getByText("Route needed")).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/vehicles/nearby", expect.objectContaining({
      body: JSON.stringify({ latitude: 36.3641642, longitude: 6.6084281, vehicleType: "car" }),
    }));
    resolveRoute({ ok: false });
    expect(await screen.findByRole("button", { name: "Retry route" })).toBeTruthy();
    expect(screen.getByText("Nearby Car")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry route" }));
    expect(await screen.findByText("$160.00")).toBeTruthy();
    expect(fetch.mock.calls.filter(([url]) => url === "/api/vehicles/nearby")).toHaveLength(1);
  });
  it("repairs incomplete search links before fetching routes or listings", () => {
    mocks.query = "pickup=Constantine&drop=Skikda";
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    render(<SearchPage />);
    expect(screen.getByRole("heading", { name: "Complete your trip details" })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
