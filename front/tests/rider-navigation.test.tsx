import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import Nav from "@/components/layout/Nav";
import { ServicesPage } from "@/features/home/components/InformationPages";

const mocks = vi.hoisted(() => ({ push: vi.fn(), path: "/services", role: "user" as "user" | "partner" | "admin" | null }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path, useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/redux/store", () => ({ useAppDispatch: () => vi.fn(), useAppSelector: () => ({ userData: mocks.role ? { role: mocks.role, name: "Rider" } : null }) }));
vi.mock("@/features/auth/components/AuthModal", () => ({ default: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="Log in" /> : null }));
afterEach(() => { cleanup(); mocks.role = "user"; mocks.path = "/services"; vi.clearAllMocks(); });

it("links to all three pages and highlights the current destination", () => {
  render(<Nav />);
  const nav = within(screen.getByRole("navigation", { name: "Primary navigation" }));
  expect(nav.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
  expect(nav.getByRole("link", { name: "Our Services" }).getAttribute("aria-current")).toBe("page");
  expect(nav.getByRole("link", { name: "About Us" }).getAttribute("href")).toBe("/about");
  expect(nav.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBeNull();
});

it("opens rider booking from the navbar", () => {
  render(<Nav />);
  fireEvent.click(screen.getByRole("button", { name: "Book a Ride" }));
  expect(mocks.push).toHaveBeenCalledWith("/user/book");
});

it("asks guests to log in before booking", () => {
  mocks.role = null;
  render(<Nav />);
  fireEvent.click(screen.getByRole("button", { name: "Book a Ride" }));
  expect(screen.getByRole("dialog", { name: "Log in" })).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();
});

it("offers the same page destinations in the mobile menu", () => {
  mocks.path = "/about";
  render(<Nav />);
  fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
  const nav = within(screen.getByRole("navigation", { name: "Mobile navigation" }));
  expect(nav.getAllByRole("link")).toHaveLength(3);
  expect(nav.getByRole("link", { name: "About Us" }).getAttribute("aria-current")).toBe("page");
  expect(nav.getByRole("link", { name: "Our Services" }).getAttribute("href")).toBe("/services");
});

it.each(["partner", "admin"] as const)("keeps rider booking out of the %s navbar", role => {
  mocks.role = role;
  render(<Nav />);
  expect(screen.queryByRole("button", { name: "Book a Ride" })).toBeNull();
});

it("carries the Services vehicle choice into booking", () => {
  render(<ServicesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Book cargo" }));
  expect(mocks.push).toHaveBeenCalledWith("/user/book?vehicle=loading");
});
