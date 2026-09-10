import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PasswordRecovery from "@/features/auth/components/PasswordRecovery";

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("axios", () => ({ default: { post: mocks.post, isAxiosError: (error: unknown) => Boolean((error as { response?: unknown })?.response) } }));
vi.mock("@/features/auth/components/AuthModal", () => ({ default: ({ open }: { open: boolean }) => open ? <div role="dialog">Sign in</div> : null }));

beforeEach(() => { vi.resetAllMocks(); window.history.replaceState(null, "", "/reset-password#token=" + "a".repeat(64)); });
afterEach(() => { cleanup(); });

function fillPasswords(confirm = "new password") {
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new password" } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: confirm } });
  fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
}

describe("password recovery screens", () => {
  it("recovers through the verified phone via WhatsApp", async () => {
    const channel = "whatsapp";
    mocks.post.mockResolvedValueOnce({ data: { challengeId: "a".repeat(64), resendAt: new Date(Date.now() + 60_000).toISOString() } });
    render(<PasswordRecovery mode="request" />);
    fireEvent.click(screen.getByRole("button", { name: "Recover by WhatsApp" }));
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.change(screen.getByLabelText("Account email"), { target: { value: "RIDER@Example.com" } });
    fireEvent.change(screen.getByLabelText("Verified phone number"), { target: { value: "+4915123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Send WhatsApp code" }));
    await screen.findByLabelText("WhatsApp code");
    expect(mocks.post).toHaveBeenCalledWith("/api/auth/phone-recovery", { email: "rider@example.com", phone: "+4915123456789", channel });
    fireEvent.change(screen.getByLabelText("WhatsApp code"), { target: { value: "123456" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new password" } });
    mocks.post.mockResolvedValueOnce({ data: { message: "Password reset" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await screen.findByRole("status");
    expect(mocks.post).toHaveBeenLastCalledWith("/api/auth/reset-password-phone", { challengeId: "a".repeat(64), otp: "123456", password: "new password", confirmPassword: "new password" });
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("requests a link and displays the generic confirmation with a retry option", async () => {
    mocks.post.mockResolvedValue({ data: { message: "If an account exists, check your inbox." } });
    render(<PasswordRecovery mode="request" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "RIDER@Example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await screen.findByRole("status");
    expect(screen.getByText(/including accounts awaiting email verification/)).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith("/api/auth/forgot-password", { email: "rider@example.com" });
    fireEvent.click(screen.getByRole("button", { name: /Try another email/ }));
    expect(screen.getByLabelText("Email address")).toBeTruthy();
  });

  it("prevents duplicate requests while a submission is pending", async () => {
    let resolve!: (value: unknown) => void;
    mocks.post.mockReturnValue(new Promise(done => { resolve = done; }));
    render(<PasswordRecovery mode="request" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "rider@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect((screen.getByRole("button", { name: "Sending link…" }) as HTMLButtonElement).disabled).toBe(true);
    resolve({ data: { message: "Check your inbox." } });
    await screen.findByRole("status");
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it("rejects mismatched passwords before submitting", () => {
    render(<PasswordRecovery mode="reset" />);
    fillPasswords("different password");
    expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("submits the link token and removes passwords and the URL fragment on success", async () => {
    mocks.post.mockResolvedValue({ data: { message: "Your password has been reset." } });
    render(<PasswordRecovery mode="reset" />);
    fillPasswords();
    await screen.findByRole("status");
    expect(mocks.post).toHaveBeenCalledWith("/api/auth/reset-password", { token: "a".repeat(64), password: "new password", confirmPassword: "new password" });
    expect(window.location.hash).toBe("");
    expect(screen.queryByLabelText("New password")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with your new password" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows expired-link errors and offers a fresh link", async () => {
    mocks.post.mockRejectedValue({ response: { data: { message: "This reset link is invalid or has expired." } } });
    render(<PasswordRecovery mode="reset" />);
    fillPasswords();
    expect((await screen.findByRole("alert")).textContent).toContain("expired");
    expect(screen.getByRole("link", { name: "Request a new reset link" }).getAttribute("href")).toBe("/forgot-password");
  });

  it("provides a recovery path when the token is missing", () => {
    window.history.replaceState(null, "", "/reset-password");
    render(<PasswordRecovery mode="reset" />);
    expect(screen.getByRole("alert").textContent).toContain("missing or invalid");
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("allows retry after a network failure", async () => {
    mocks.post.mockRejectedValueOnce(new Error("network"));
    render(<PasswordRecovery mode="reset" />);
    fillPasswords();
    await screen.findByRole("alert");
    await waitFor(() => expect((screen.getByRole("button", { name: "Reset password" }) as HTMLButtonElement).disabled).toBe(false));
    mocks.post.mockResolvedValue({ data: { message: "Your password has been reset." } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await screen.findByRole("status");
  });
});
