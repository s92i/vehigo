import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PublicHome from "@/features/home/components/PublicHome";
import BookingPage from "@/app/user/book/page";

const mocks = vi.hoisted(() => ({ push: vi.fn(), role: null as "user" | "partner" | "admin" | null, query: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams(mocks.query) }));
vi.mock("@/redux/store", () => ({ useAppSelector: () => ({ userData: mocks.role ? { role: mocks.role } : null }) }));
vi.mock("@/features/auth/components/AuthModal", () => ({ default: ({ open, onClose }: { open: boolean; onClose: () => void }) => open ? <div role="dialog" aria-label="Log in"><button onClick={onClose}>Close login</button></div> : null }));

afterEach(() => { cleanup(); mocks.role = null; mocks.query = ""; vi.clearAllMocks(); });

describe("homepage booking entry points", () => {
  it.each([
    ["bikes", "bike", "Bike"], ["autos", "auto", "Auto"], ["cars", "car", "Car"], ["cargo", "loading", "Cargo"], ["trucks", "truck", "Truck"],
  ])("opens booking from %s with the matching vehicle selected", (category, vehicle, label) => {
    mocks.role = "user";
    render(<PublicHome />);
    fireEvent.click(screen.getByRole("button", { name: `Book ${category}` }));
    expect(mocks.push).toHaveBeenCalledWith(`/user/book?vehicle=${vehicle}`);
    mocks.query = new URL(mocks.push.mock.calls[0][0], "http://localhost").search;
    cleanup();
    render(<BookingPage />);
    expect((screen.getByRole("radio", { name: label }) as HTMLInputElement).checked).toBe(true);
  });

  it.each(["Book any vehicle", "Find my ride", "Let’s get moving"])("takes a rider to /user/book from %s", name => {
    mocks.role = "user";
    render(<PublicHome />);
    fireEvent.click(screen.getByRole("button", { name }));
    expect(mocks.push).toHaveBeenCalledWith("/user/book");
  });

  it("uses the server role while the client profile is loading", () => {
    render(<PublicHome isRider />);
    fireEvent.click(screen.getByRole("button", { name: "Book cars" }));
    expect(mocks.push).toHaveBeenCalledWith("/user/book?vehicle=car");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks guests to sign in and allows them to close the dialog", () => {
    render(<PublicHome />);
    fireEvent.click(screen.getByRole("button", { name: "Book bikes" }));
    expect(screen.getByRole("dialog", { name: "Log in" })).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close login" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["partner", "admin"] as const)("does not send a %s profile into rider booking", role => {
    mocks.role = role;
    render(<PublicHome isRider />);
    fireEvent.click(screen.getByRole("button", { name: "Book cars" }));
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
