import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminDashboard from "@/features/admin/components/AdminDashboard";
import RideExplorer from "@/features/admin/operations/RideExplorer";
import GlobalActivity from "@/features/admin/operations/GlobalActivity";
import type { AdminRide, OperationsOverview } from "@/features/admin/operations/types";
vi.mock("@/features/admin/components/ReviewCentre", () => ({ default: () => <h2>Original review queues</h2> }));
const fetchMock = vi.fn();
const ride: AdminRide = { id: "a".repeat(24), riderName: "Test Rider", partnerName: "Test Partner", pickup: "City centre", drop: "Airport", vehicleType: "car", status: "accepted", distanceKm: 12, estimatedFare: 45, paymentMethod: "cash", createdAt: "2026-09-13T10:00:00Z", expiresAt: "2026-09-13T10:10:00Z" };
const overview: OperationsOverview = { generatedAt: "2026-09-13T12:00:00Z", total: 5, completed: 2, cancelled: 1, expired: 1, active: 1, waiting: 0, inProgress: 1, collectedOnline: 80, availablePartners: 2, totalPartners: 3, totalRiders: 6, pendingPayments: 1, pendingRefunds: 0, pendingReviews: 2, statuses: [{ status: "completed", count: 2 }], trend: [{ day: "2026-09-13", requested: 5, completed: 2 }], recentRides: [ride], activity: [] };
const response = (data: unknown) => Promise.resolve({ ok: true, json: async () => data });
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset().mockImplementation((url: string) => response(url.includes("operations") ? overview : url.includes("activity") ? { items: [], total: 0, page: 1, pages: 1 } : url.includes(ride.id) ? { ride } : { rides: [ride], page: 1, pages: 2, total: 21 }));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("admin workspace", () => {
  it("opens the overview, shows USD collections and opens an admin ride detail", async () => {
    render(<AdminDashboard />);
    expect(await screen.findByText("$80.00")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "View ride AAAAAAAA" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("Full reference: " + ride.id)).toBeTruthy();
    expect(screen.getByText(/does not record whether the partner collected/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close ride details" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Review centre" }));
    expect(await screen.findByText("Original review queues")).toBeTruthy();
  });
  it("opens live payment attention across all time", async () => {
    render(<AdminDashboard />); await screen.findByText("$80.00");
    fireEvent.click(screen.getByRole("button", { name: /1 pending payments/ }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("payment=pending"));
    expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("range=all");
  });
  it("searches, paginates and resets the page when filters change", async () => {
    render(<RideExplorer range="30" onOpen={vi.fn()} />); await screen.findByText("Test Rider");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("page=2"));
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "completed" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("status=completed"));
    expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("page=1");
    fireEvent.change(screen.getByRole("textbox", { name: "Search rides" }), { target: { value: "Airport" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("q=Airport"));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("textbox")).toHaveProperty("value", "");
  });
  it("ignores late responses after changing filters", async () => {
    let resolve!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    fetchMock.mockImplementationOnce(() => response({ rides: [], page: 1, pages: 1, total: 0 }));
    render(<RideExplorer range="30" onOpen={vi.fn()} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "cancelled" } });
    await screen.findByText("No rides to show");
    await act(async () => resolve({ ok: true, json: async () => ({ rides: [ride], page: 1, pages: 1, total: 1 }) }));
    expect(screen.queryByText("Test Rider")).toBeNull();
  });
  it("clears previously loaded private data when admin access is revoked", async () => {
    render(<RideExplorer range="30" onOpen={vi.fn()} />);
    await screen.findByText("Test Rider");
    fetchMock.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 403, json: async () => ({ message: "Admin access required." }) }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("Admin access required.");
    expect(screen.queryByText("Test Rider")).toBeNull();
  });
  it("recovers from a failed activity load and filters categories", async () => {
    fetchMock.mockRejectedValueOnce(new Error("Connection lost"));
    render(<GlobalActivity range="7" onOpen={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Connection lost"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("No activity in this period");
    fireEvent.click(screen.getByRole("button", { name: "reviews" }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("kind=reviews"));
  });
});
