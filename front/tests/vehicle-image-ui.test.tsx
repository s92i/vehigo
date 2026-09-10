import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import VehiclePhotoManager from "@/features/partner/components/VehiclePhotoManager";

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:vehicle-preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup(); vi.unstubAllGlobals();
  URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke;
});
const photo = () => new File(["photo"], "vehicle.jpg", { type: "image/jpeg" });
const select = (file: File) => fireEvent.change(screen.getByLabelText("Vehicle photo", { selector: "input" }), { target: { files: [file] } });

it("previews a selected file, uploads it, and displays the saved image", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ imageUrl: "/api/vehicles/car/image?v=new" }) });
  vi.stubGlobal("fetch", fetch);
  render(<VehiclePhotoManager />);
  const file = photo(); select(file);
  expect(screen.getByRole("img").getAttribute("src")).toBe("blob:vehicle-preview");
  fireEvent.click(screen.getByRole("button", { name: "Save photo" }));
  expect(await screen.findByRole("status")).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("src")).toBe("/api/vehicles/car/image?v=new");
  expect(fetch.mock.calls[0][0]).toBe("/api/partner/vehicle/image");
  expect(fetch.mock.calls[0][1].body.get("image")).toBe(file);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:vehicle-preview");
});

it("retains the selection after a failed upload and supports retry", async () => {
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ message: "Storage unavailable. Try again." }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ imageUrl: "/api/vehicles/car/image" }) });
  vi.stubGlobal("fetch", fetch);
  render(<VehiclePhotoManager imageUrl="/old-photo" />);
  select(photo()); fireEvent.click(screen.getByRole("button", { name: "Save photo" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Storage unavailable. Try again.");
  expect(screen.getByRole("img").getAttribute("src")).toBe("blob:vehicle-preview");
  fireEvent.click(screen.getByRole("button", { name: "Save photo" }));
  await screen.findByRole("status");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("discards an unsaved image and restores the existing photo", async () => {
  render(<VehiclePhotoManager imageUrl="/old-photo" />);
  select(photo()); fireEvent.click(screen.getByRole("button", { name: "Discard selection" }));
  await waitFor(() => expect(screen.getByRole("img").getAttribute("src")).toBe("/old-photo"));
  expect(screen.queryByRole("button", { name: "Save photo" })).toBeNull();
});

it("rejects an unsupported file without replacing the current photo", () => {
  render(<VehiclePhotoManager imageUrl="/old-photo" />);
  select(new File(["document"], "document.pdf", { type: "application/pdf" }));
  expect(screen.getByRole("alert").textContent).toContain("JPEG, PNG, or WebP");
  expect(screen.getByRole("img").getAttribute("src")).toBe("/old-photo");
  expect(screen.queryByRole("button", { name: "Save photo" })).toBeNull();
});
