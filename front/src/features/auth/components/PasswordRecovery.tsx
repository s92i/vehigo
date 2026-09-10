"use client";

import axios from "axios";
import { CircleDashed, Eye, EyeOff, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import AuthModal from "./AuthModal";
import WhatsappRecovery from "./WhatsappRecovery";

function subscribeToHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function readToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

const inputClass =
  "mt-2 w-full rounded-xl border border-black/20 px-4 py-3 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black disabled:opacity-60";
const buttonClass =
  "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer";

export default function PasswordRecovery({
  mode,
}: {
  mode: "request" | "reset";
}) {
  const token = useSyncExternalStore(subscribeToHash, readToken, () => null);
  const [whatsappRecovery, setWhatsappRecovery] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const isRequest = mode === "request";
  const validToken = /^[a-f0-9]{64}$/.test(token ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    if (!isRequest && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await axios.post(
        isRequest ? "/api/auth/forgot-password" : "/api/auth/reset-password",
        isRequest
          ? { email: email.trim().toLowerCase() }
          : { token, password, confirmPassword },
      );
      setMessage(response.data.message);
      setPassword("");
      setConfirmPassword("");
      if (!isRequest) {
        window.history.replaceState(null, "", window.location.pathname);
        window.dispatchEvent(new Event("hashchange"));
      }
    } catch (cause) {
      setError(
        axios.isAxiosError(cause) &&
          typeof cause.response?.data?.message === "string"
          ? cause.response.data.message
          : "Unable to connect. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12 text-black">
      <section
        className="w-full max-w-md rounded-3xl border border-black/10 bg-white p-6 shadow-xl sm:p-8"
        aria-labelledby="recovery-title"
        aria-busy={loading}
      >
        <Link
          href="/"
          className="block text-center text-3xl font-extrabold tracking-widest"
        >
          VEHIGO
        </Link>
        <div className="mx-auto my-6 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <LockKeyhole aria-hidden="true" size={24} />
        </div>
        <h1 id="recovery-title" className="text-center text-2xl font-semibold">
          {message
            ? isRequest
              ? "Check your email"
              : "Password reset"
            : isRequest
              ? "Forgot your password?"
              : "Choose a new password"}
        </h1>
        {whatsappRecovery ? <WhatsappRecovery onBack={() => setWhatsappRecovery(false)} onSignIn={() => setLoginOpen(true)} /> : message ? (
          <div className="mt-5 space-y-5">
            <p role="status" className="text-sm leading-6 text-gray-600">
              {message}
            </p>
            {isRequest && (
              <p className="text-sm leading-6 text-gray-500">
                Links expire after 30 minutes and support email and Google accounts,
                including accounts awaiting email verification. If you signed up by phone and have not verified your email, use WhatsApp recovery below. If you need
                another link, wait one minute before requesting it. Google
                sign-in remains available if you already use it.
              </p>
            )}
            {isRequest && (
              <button
                type="button"
                className="w-full text-sm font-medium underline cursor-pointer"
                onClick={() => {
                  setMessage("");
                  setError("");
                }}
              >
                Try another email or request a new link
              </button>
            )}
          </div>
        ) : !isRequest && token === null ? (
          <p role="status" className="mt-5 text-sm text-gray-500">
            Loading reset form…
          </p>
        ) : !isRequest && !validToken ? (
          <p role="alert" className="mt-5 text-sm leading-6 text-red-600">
            This reset link is missing or invalid. Please request a new link.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-5">
            <p className="text-sm leading-6 text-gray-500">
              {isRequest
                ? "Enter your account email and we’ll send you a link to reset your password."
                : "Use at least 6 characters. You’ll sign in again after resetting your password."}
            </p>
            {isRequest ? (
              <label className="block text-sm font-medium">
                Email address
                <input
                  className={inputClass}
                  type="email"
                  name="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={loading}
                  required
                />
              </label>
            ) : (
              <>
                <label className="block text-sm font-medium">
                  New password
                  <input
                    className={inputClass}
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={72}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={loading}
                    required
                  />
                </label>
                <label className="block text-sm font-medium">
                  Confirm new password
                  <input
                    className={inputClass}
                    type={showPassword ? "text" : "password"}
                    name="confirmPassword"
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={72}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    disabled={loading}
                    required
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  disabled={loading}
                  aria-pressed={showPassword}
                  className="flex items-center gap-2 text-sm text-gray-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  {showPassword ? "Hide passwords" : "Show passwords"}
                </button>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <button type="submit" className={buttonClass} disabled={loading}>
              {loading && (
                <CircleDashed
                  aria-hidden="true"
                  size={18}
                  className="animate-spin"
                />
              )}
              {loading
                ? isRequest
                  ? "Sending link…"
                  : "Resetting password…"
                : isRequest
                  ? "Send reset link"
                  : "Reset password"}
            </button>
          </form>
        )}
        {isRequest && !whatsappRecovery && <button type="button" disabled={loading} onClick={() => { setWhatsappRecovery(true); setMessage(""); }} className="mt-5 w-full text-sm font-medium underline">Recover by WhatsApp</button>}
        {!isRequest && !message && (
          <Link
            href="/forgot-password"
            className="mt-5 block text-center text-sm font-medium underline"
          >
            Request a new reset link
          </Link>
        )}
        <button
          type="button"
          disabled={loading}
          className="mt-6 w-full text-center text-sm font-medium hover:underline disabled:opacity-60 cursor-pointer"
          onClick={() => setLoginOpen(true)}
        >
          {message && !isRequest
            ? "Sign in with your new password"
            : "Back to sign in"}
        </button>
      </section>
      <AuthModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </main>
  );
}
