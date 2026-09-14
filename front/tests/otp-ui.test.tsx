import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const mocks = vi.hoisted(() => ({ post: vi.fn(), signIn: vi.fn(), update: vi.fn(), refresh: vi.fn(), push: vi.fn(), close: vi.fn() }));
vi.mock("axios", () => ({ default: { post: mocks.post, isAxiosError: (error: unknown) => Boolean((error as { response?: unknown })?.response) } }));
vi.mock("next-auth/react", () => ({ signIn: mocks.signIn, useSession: () => ({ update: mocks.update }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));
import AuthModal from "@/features/auth/components/AuthModal";
const challenge = (channel = "whatsapp") => ({ challengeId: "a".repeat(64), channel, destination: channel === "whatsapp" ? "+•••• 6789" : "r•••@example.com", expiresAt: new Date(Date.now() + 600_000).toISOString(), resendAt: new Date(Date.now() + 60_000).toISOString() });
beforeEach(() => { vi.resetAllMocks(); mocks.post.mockResolvedValue({ data: challenge() }); mocks.signIn.mockResolvedValue({ ok: true }); });
afterEach(cleanup);
function login() {
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "rider@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secure password" } });
  fireEvent.click(screen.getByRole("button", { name: "Login" }));
}
it("offers email and WhatsApp at signup, requires a phone and signs in only after verification", async () => {
  const channel = "whatsapp";
  mocks.post.mockResolvedValue({ data: { ...challenge(), channel } });
  render(<AuthModal open onClose={mocks.close} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
  fireEvent.click(screen.getByRole("radio", { name: /I want to book rides/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue as a user" }));
  expect((screen.getByRole("radio", { name: "Email" }) as HTMLInputElement).checked).toBe(true);
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(screen.queryByRole("radio", { name: /SMS/i })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "WhatsApp" }));
  expect((screen.getByLabelText("Mobile number") as HTMLInputElement).required).toBe(true);
  fireEvent.change(screen.getByPlaceholderText("Full Name"), { target: { value: "Rider" } });
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "RIDER@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secure password" } });
  fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "+4915123456789" } });
  fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
  await screen.findByText("Verify Phone");
  expect(mocks.post).toHaveBeenCalledWith("/api/auth/register", { name: "Rider", email: "rider@example.com", password: "secure password", role: "user", channel, phone: "+4915123456789" });
  expect(mocks.signIn).not.toHaveBeenCalled();
  fireEvent.paste(screen.getByLabelText("OTP digit 1"), { clipboardData: { getData: () => "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and Create Account" }));
  await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
  expect(mocks.signIn).toHaveBeenCalledWith("credentials", { challengeId: "a".repeat(64), otp: "123456", redirect: false });
  expect(mocks.update).toHaveBeenCalledOnce();
  expect(mocks.push).toHaveBeenCalledWith("/user/book");
});
it("starts password login with OTP and supports email selection", async () => {
  mocks.post.mockResolvedValue({ data: challenge("email") });
  render(<AuthModal open onClose={mocks.close} />);
  expect(screen.queryByRole("option", { name: /SMS/i })).toBeNull();
  fireEvent.change(screen.getByLabelText("Login verification method"), { target: { value: "email" } });
  login();
  await screen.findByText("Verify Email");
  expect(mocks.post).toHaveBeenCalledWith("/api/auth/login-otp", { email: "rider@example.com", password: "secure password", channel: "email" });
  expect(mocks.signIn).not.toHaveBeenCalled();
  expect((await screen.findByRole("button", { name: /Resend in/ }) as HTMLButtonElement).disabled).toBe(true);
});
it("shows verification errors and keeps the session closed", async () => {
  mocks.signIn.mockResolvedValue({ ok: false, error: "CredentialsSignin" });
  render(<AuthModal open onClose={mocks.close} />); login();
  await screen.findByText("Verify Phone");
  fireEvent.change(screen.getByLabelText("OTP digit 1"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and Sign In" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Invalid");
  expect(mocks.close).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});
it("allows resending an expired code and changing the delivery method", async () => {
  mocks.post.mockResolvedValueOnce({ data: { ...challenge(), expiresAt: new Date(0).toISOString(), resendAt: new Date(0).toISOString() } });
  render(<AuthModal open onClose={mocks.close} />); login();
  await screen.findByText("Verify Phone");
  expect((await screen.findByRole("status")).textContent).toContain("expired");
  fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
  await screen.findByRole("button", { name: /Resend in/ });
  expect(mocks.post).toHaveBeenLastCalledWith("/api/auth/resend-otp", { challengeId: "a".repeat(64) });
  fireEvent.click(screen.getByRole("button", { name: "Change details or method" }));
  expect(screen.getByLabelText("Login verification method")).toBeTruthy();
  expect((screen.getByPlaceholderText("Password") as HTMLInputElement).value).toBe("");
});
it("keeps Google outside the OTP flow", async () => {
  render(<AuthModal open onClose={mocks.close} />);
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith("google", { redirectTo: window.location.href }));
  expect(mocks.post).toHaveBeenCalledWith("/api/auth/signup-intent", { role: "user" });
});
it("shows delivery failures without advancing to verification", async () => {
  mocks.post.mockRejectedValue({ response: { data: { message: "WhatsApp verification is temporarily unavailable. Please choose another method." } } });
  render(<AuthModal open onClose={mocks.close} />); login();
  expect((await screen.findByRole("alert")).textContent).toContain("choose another method");
  expect(screen.queryByText("Verify Phone")).toBeNull();
});

it("requires a role and preserves details when changing it", () => {
  render(<AuthModal open onClose={mocks.close} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
  expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /I want to book rides/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue as a user" }));
  fireEvent.change(screen.getByPlaceholderText("Full Name"), { target: { value: "Alex" } });
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "alex@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Change role" }));
  fireEvent.click(screen.getByRole("radio", { name: /I want to be a partner/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue as a partner" }));
  expect((screen.getByPlaceholderText("Full Name") as HTMLInputElement).value).toBe("Alex");
  expect((screen.getByPlaceholderText("Email") as HTMLInputElement).value).toBe("alex@example.com");
  expect(screen.getByText(/You can accept trips once approved/)).toBeTruthy();
});

it("verifies a partner signup before opening vehicle setup", async () => {
  mocks.update.mockResolvedValue({ user: { role: "partner" } });
  render(<AuthModal open onClose={mocks.close} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
  fireEvent.click(screen.getByRole("radio", { name: /I want to be a partner/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue as a partner" }));
  fireEvent.change(screen.getByPlaceholderText("Full Name"), { target: { value: "Partner" } });
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "partner@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secure password" } });
  fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
  await screen.findByText("Verify Phone");
  expect(mocks.post).toHaveBeenCalledWith("/api/auth/register", expect.objectContaining({ role: "partner" }));
  expect(mocks.push).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  fireEvent.change(screen.getByLabelText("OTP digit 1"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and Create Account" }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/partner/onboarding/vehicle"));
});

it("carries the partner choice into Google signup", async () => {
  render(<AuthModal open onClose={mocks.close} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
  fireEvent.click(screen.getByRole("radio", { name: /I want to be a partner/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue as a partner" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith("google", { redirectTo: "/partner/onboarding/vehicle" }));
  expect(mocks.post).toHaveBeenCalledWith("/api/auth/signup-intent", { role: "partner" });
});
