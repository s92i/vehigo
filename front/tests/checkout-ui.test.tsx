import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Checkout from "@/features/rides/components/Checkout";
import type { RideView } from "@/features/rides/types";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/features/rides/client", () => ({ rideApi: api }));
const ride: RideView = { id: "a".repeat(24), vehicleType: "car", pickup: { text: "City centre", position: [36.3, 6.6] }, drop: { text: "Airport", position: [36.4, 6.7] }, status: "accepted", expiresAt: "2026-09-10T12:00:00Z", distanceKm: 12.5, baseFare: 20, pricePerKm: 2, estimatedFare: 45, waitingCharge: 1, partnerName: "Test Partner", vehicleModel: "City Car", vehicleNumber: "CAR123" };
beforeEach(() => {
  api.mockReset().mockResolvedValue({ onlineAvailable: true });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);

describe("checkout", () => {
  it("shows a dollar fare, full route, partner and accessible payment choices", async () => {
    render(<Checkout ride={ride} onChange={vi.fn()} />);
    expect(screen.getByText("City centre")).toBeTruthy();
    expect(screen.getByText("Airport")).toBeTruthy();
    expect(screen.getAllByText("Test Partner")).toHaveLength(2); // Ride summary and chat recipient.
    expect(screen.getByRole("button", { name: "Chat with partner" })).toBeTruthy();
    expect(screen.getByText("$45.00")).toBeTruthy();
    expect(screen.getByText("$20.00")).toBeTruthy();
    expect(screen.getByText("$25.00")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Cash/ })).toHaveProperty("checked", true);
    await waitFor(() => expect(screen.getByRole("radio", { name: /Online payment/ })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("radio", { name: /Online payment/ }));
    expect(screen.getByRole("button", { name: "Proceed to payment" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/₹|INR|rupee/i);
  });
  it("persists cash without sending a browser-supplied amount and restores confirmation", async () => {
    const onChange = vi.fn();
    const saved = { ...ride, paymentMethod: "cash" as const, paymentStatus: "unpaid" as const, checkoutConfirmedAt: new Date().toISOString(), paymentAmount: 45 };
    api.mockResolvedValueOnce({ onlineAvailable: false }).mockResolvedValueOnce({ ride: saved });
    const { rerender } = render(<Checkout ride={ride} onChange={onChange} />);
    await screen.findByText("Currently unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(saved));
    expect(api).toHaveBeenLastCalledWith(`/api/rides/${ride.id}/checkout`, { method: "cash" }, "POST");
    rerender(<Checkout ride={saved} onChange={onChange} />);
    expect(screen.getByRole("heading", { name: "You’re all set." })).toBeTruthy();
    expect(screen.getByText("Due after your ride · USD")).toBeTruthy();
    expect(screen.queryByText("Paid online")).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm booking" })).toBeNull();
  });
  it("prevents double submission and allows retry after a failure", async () => {
    let reject!: (reason: Error) => void;
    api.mockResolvedValueOnce({ onlineAvailable: true }).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    render(<Checkout ride={ride} onChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("radio", { name: /Online payment/ })).toHaveProperty("disabled", false));
    const button = screen.getByRole("button", { name: "Confirm booking" });
    fireEvent.click(button); fireEvent.click(button);
    expect(api).toHaveBeenCalledTimes(2);
    await act(async () => reject(new Error("Connection lost")));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Connection lost");
    expect(screen.getByRole("button", { name: "Confirm booking" })).toHaveProperty("disabled", false);
  });
  it("requires an explicit cancellation choice, and keeping the ride sends no mutation", async () => {
    const onChange = vi.fn();
    render(<Checkout ride={ride} onChange={onChange} />);
    await waitFor(() => expect(screen.getByRole("radio", { name: /Online payment/ })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    expect(screen.getByRole("dialog", { name: "Cancel this trip?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep my trip" }));
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    api.mockResolvedValueOnce({ ride: { ...ride, status: "cancelled" } });
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel trip" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled" })));
  });
  it("does not offer online payment when unconfigured, and does not confirm a missing fare", async () => {
    api.mockResolvedValue({ onlineAvailable: false });
    render(<Checkout ride={{ ...ride, estimatedFare: undefined }} onChange={vi.fn()} />);
    await screen.findByText("Currently unavailable");
    expect(screen.getByRole("radio", { name: /Online payment/ })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Confirm booking" })).toHaveProperty("disabled", true);
  });
  it("shows a verified online payment without allowing another charge", () => {
    render(<Checkout ride={{ ...ride, paymentMethod: "card", paymentStatus: "paid", checkoutConfirmedAt: new Date().toISOString(), paymentAmount: 45 }} onChange={vi.fn()} />);
    expect(screen.getByText("Paid online")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });
});
