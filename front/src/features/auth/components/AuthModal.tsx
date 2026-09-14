"use client";

import axios from "axios";
import { ArrowUpRight, CarFront, CircleDashed, Eye, EyeOff, Lock, Mail, Sparkles, User, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { signIn, useSession } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useCallback,
  useId,
  useState,
  useRef,
} from "react";
import { SignupProgress, SignupRoleChoice } from "./SignupJourney";
import { signupDestination, type SignupRole } from "../signup-role";
import styles from "./auth-modal.module.css";

type propType = {
  open: boolean;
  onClose: () => void;
};

type stepType = "login" | "role" | "signup" | "otp";
type authAction = "google" | "login" | "signup" | "verify" | "resend";

type Challenge = {
  challengeId: string;
  channel: "email" | "whatsapp";
  destination: string;
  expiresAt: string;
  resendAt: string;
};

const AuthModal = ({ open, onClose }: propType) => {
  const { update: updateSession } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<stepType>("login");
  const [role, setRole] = useState<SignupRole | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  const [loginChannel, setLoginChannel] = useState<"auto" | "email" | "whatsapp">(
    "auto",
  );
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [purpose, setPurpose] = useState<"login" | "signup">("login");
  const [seconds, setSeconds] = useState(0);
  const [expired, setExpired] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingAction, setPendingAction] = useState<authAction | null>(null);
  const [err, setErr] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);

  const titleId = useId();
  const loading = pendingAction !== null;
  const isSignup = step === "role" || step === "signup" || (step === "otp" && purpose === "signup");

  const closeDialog = useCallback(() => {
    setPassword("");
    setOtp(["", "", "", "", "", ""]);
    setChallenge(null);
    setStep("login");
    setRole(null);
    setErr("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.querySelector<HTMLElement>("[data-step-focus], input:not([type=radio])")?.focus();
    dialogRef.current?.scrollTo?.({ top: 0 });
  }, [open, step]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) {
        closeDialog();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [loading, open, closeDialog]);

  useEffect(() => {
    if (!challenge) return;
    const tick = () => {
      setSeconds(
        Math.max(
          0,
          Math.ceil((Date.parse(challenge.resendAt) - Date.now()) / 1000),
        ),
      );
      setExpired(Date.parse(challenge.expiresAt) <= Date.now());
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  const acceptChallenge = (data: Challenge, action: "signup" | "login") => {
    setChallenge(data);
    setPurpose(action);
    setPassword("");
    setOtp(["", "", "", "", "", ""]);
    switchStep("otp");
  };

  const switchStep = (nextStep: stepType) => {
    setErr("");
    setShowPassword(false);
    setStep(nextStep);
  };

  const submitLoginOnEnter = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const handleSignup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErr("");
    if (!role) {
      switchStep("role");
      return;
    }
    setPendingAction("signup");

    try {
      const { data } = await axios.post<Challenge>("/api/auth/register", {
        name,
        email: email.trim().toLowerCase(),
        password,
        role,
        channel,
        ...(channel !== "email" ? { phone } : {}),
      });
      acceptChallenge(data, "signup");
    } catch (error: unknown) {
      const message =
        axios.isAxiosError(error) &&
        typeof error.response?.data?.message === "string"
          ? error.response.data.message
          : "Something went wrong";

      setErr(message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErr("");

    const verificationCode = otp.join("");

    if (!/^\d{6}$/.test(verificationCode)) {
      setErr("Enter the complete 6-digit OTP.");
      return;
    }

    setPendingAction("verify");

    try {
      const result = await signIn("credentials", {
        challengeId: challenge?.challengeId,
        otp: verificationCode,
        redirect: false,
      });
      if (!result?.ok || result.error) {
        setErr(
          "Invalid, expired or already used code. After five attempts, start again.",
        );
        return;
      }
      const session = await updateSession();
      closeDialog();
      if (purpose === "signup") {
        router.push(signupDestination(session?.user?.role === "partner" ? "partner" : "user"));
      }
      router.refresh();
    } catch (error: unknown) {
      const message =
        axios.isAxiosError(error) &&
        typeof error.response?.data?.message === "string"
          ? error.response.data.message
          : "Unable to verify your code. Please try again.";

      setErr(message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErr("");

    if (!email.trim() || !password) {
      setErr("Email and password are required.");
      return;
    }

    setPendingAction("login");

    try {
      const { data } = await axios.post<Challenge>("/api/auth/login-otp", {
        email: email.trim().toLowerCase(),
        password,
        channel: loginChannel,
      });
      acceptChallenge(data, "login");
    } catch (error: unknown) {
      setErr(
        axios.isAxiosError(error) &&
          typeof error.response?.data?.message === "string"
          ? error.response.data.message
          : "Unable to sign in right now. Please try again.",
      );
    } finally {
      setPendingAction(null);
    }
  };

  const handleResend = async () => {
    if (!challenge || loading || seconds > 0) return;
    setErr("");
    setPendingAction("resend");
    try {
      const { data } = await axios.post<Challenge>("/api/auth/resend-otp", {
        challengeId: challenge.challengeId,
      });
      acceptChallenge(data, purpose);
    } catch (error: unknown) {
      setErr(
        axios.isAxiosError(error) &&
          typeof error.response?.data?.message === "string"
          ? error.response.data.message
          : "Unable to resend your code. Please try again.",
      );
      if (
        axios.isAxiosError(error) &&
        typeof error.response?.data?.retryAfter === "number"
      ) {
        setChallenge({
          ...challenge,
          resendAt: new Date(
            Date.now() + error.response.data.retryAfter * 1000,
          ).toISOString(),
        });
      }
    } finally {
      setPendingAction(null);
    }
  };

  const handleGoogleLogin = async () => {
    setErr("");
    setPendingAction("google");

    try {
      await axios.post("/api/auth/signup-intent", { role: step === "signup" ? role : "user" });
      await signIn("google", { redirectTo: step === "signup" && role ? signupDestination(role) : window.location.href });
    } catch {
      setErr("Unable to start Google sign-in. Please try again.");
      setPendingAction(null);
    }
  };

  const handleChangeOtp = (index: number, value: string) => {
    if (/^\d{6}$/.test(value)) {
      setOtp(value.split(""));
      document.getElementById("otp-5")?.focus();
      return;
    }
    if (!/^[0-9]?$/.test(value)) return;
    const updated = [...otp];
    updated[index] = value;
    setOtp(updated);

    if (value && index < otp.length - 1) {
      document.getElementById(`otp-${index + 1}`)?.focus();
    }

    if (!value && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 px-4 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !loading) {
              closeDialog();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            exit={{ opacity: 0, scale: 0.95, y: 40 }}
            className={`${styles.dialog} relative max-h-[92dvh] w-full ${isSignup ? "max-w-[500px]" : "max-w-md"} overflow-y-auto rounded-3xl border border-black/10 bg-white p-6 shadow-[0_40px_100px_rgba(0,0,0,0.25)] sm:p-8`}
            ref={dialogRef}
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)')).filter(element => element.getAttribute("tabindex") !== "-1");
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (event.shiftKey && (document.activeElement === first || !focusable.includes(document.activeElement as HTMLElement))) { event.preventDefault(); last?.focus(); }
              else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-busy={loading}
          >
            <button
              type="button"
              className="absolute right-4 top-4 cursor-pointer text-gray-500 transition hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
              onClick={closeDialog}
              disabled={loading}
              aria-label="Close authentication dialog"
            >
              <X size={20} />
            </button>
            <div className={styles.brand}>
              <span className={styles.brandMark}><ArrowUpRight size={22} aria-hidden="true" /></span>
              <strong id={titleId}>VEHIGO</strong><span>Your next chapter starts here.</span>
            </div>
            {isSignup && <SignupProgress step={step === "role" ? 1 : step === "signup" ? 2 : 3} />}
            {step === "role" && <div>
              <SignupRoleChoice role={role} onChange={setRole} onContinue={() => { if (role) switchStep("signup"); }} />
              <p className="mt-6 text-center text-xs text-slate-500">Already have an account? <button type="button" onClick={() => switchStep("login")} className="cursor-pointer font-semibold text-slate-800 hover:underline">Login</button></p>
            </div>}
            {step === "signup" && <>
              <h2 className={styles.heading}>Make it your journey.</h2>
              <p className={styles.description}>Create your {role === "partner" ? "partner" : "user"} account to {role === "partner" ? "start listing your vehicle." : "find your next ride."}</p>
              <div className={styles.summary}><span>{role === "partner" ? <Sparkles size={16} aria-hidden="true" /> : <CarFront size={16} aria-hidden="true" />}{role === "partner" ? "Partner account" : "User account"}</span><button type="button" onClick={() => switchStep("role")} disabled={loading}>Change role</button></div>
            </>}
            {(step === "login" || step === "signup") && <>
            <button
              type="button"
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-black/20 text-sm font-semibold transition hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleGoogleLogin}
              disabled={loading}
            >
              {pendingAction === "google" ? (
                <>
                  <CircleDashed size={18} className="animate-spin" />
                  Connecting…
                </>
              ) : (
                <>
                  <Image src="/google.png" alt="" width={20} height={20} />
                  Continue with Google
                </>
              )}
            </button>
            <div className="my-6 flex items-center gap-4">
              <div className="h-px flex-1 bg-black/10" />
              <div className="text-xs text-gray-500">{step === "signup" ? "or use your email" : "OR"}</div>
              <div className="h-px flex-1 bg-black/10" />
            </div>
            </>}
            {step === "login" && (
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <h2 className="text-xl font-semibold">Welcome Back</h2>
                <form className="mt-5 space-y-4" onSubmit={handleLogin}>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <Mail size={18} className="text-gray-500" />
                    <input
                      type="email"
                      name="email"
                      placeholder="Email"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setEmail(event.target.value)}
                      onKeyDown={submitLoginOnEnter}
                      value={email}
                      autoComplete="email"
                      aria-label="Email"
                      disabled={loading}
                      required
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <Lock size={18} className="text-gray-500" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Password"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setPassword(event.target.value)}
                      onKeyDown={submitLoginOnEnter}
                      value={password}
                      autoComplete="current-password"
                      aria-label="Password"
                      disabled={loading}
                      required
                    />
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer text-gray-500 transition hover:text-black"
                      onClick={() => setShowPassword((visible) => !visible)}
                      disabled={loading}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <label className="block text-sm font-medium">
                    Receive your login code via
                    <select
                      aria-label="Login verification method"
                      value={loginChannel}
                      onChange={(event) =>
                        setLoginChannel(
                          event.target.value as typeof loginChannel,
                        )
                      }
                      disabled={loading}
                      className="mt-2 w-full rounded-xl border border-black/20 bg-white px-3 py-3"
                    >
                      <option value="auto">Use my signup method</option>
                      <option value="email">Email</option>
                      <option value="whatsapp">WhatsApp to my verified phone</option>
                    </select>
                  </label>
                  <div className="text-right">
                    <Link
                      href="/forgot-password"
                      onClick={closeDialog}
                      className="text-sm font-medium text-gray-600 hover:text-black hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  {err && (
                    <p className="text-sm text-red-600" role="alert">
                      {err}
                    </p>
                  )}
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={loading}
                  >
                    {pendingAction === "login" ? (
                      <>
                        <CircleDashed size={18} className="animate-spin" />
                        <span className="ml-2">Signing in…</span>
                      </>
                    ) : (
                      "Login"
                    )}
                  </button>
                </form>
                <p className="mt-6 text-center text-sm text-gray-500">
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchStep("role")}
                    disabled={loading}
                    className="cursor-pointer font-medium text-black hover:underline"
                  >
                    Sign Up
                  </button>
                </p>
              </motion.div>
            )}
            {step === "signup" && (
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <form className="mt-5 space-y-4" onSubmit={handleSignup}>
                  <label htmlFor={`${titleId}-name`} className={styles.fieldLabel}>Full name</label>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <User size={18} className="text-gray-500" />
                    <input
                      type="text"
                      name="name"
                      id={`${titleId}-name`}
                      placeholder="Full Name"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setName(event.target.value)}
                      value={name}
                      autoComplete="name"
                      maxLength={100}
                      disabled={loading}
                      required
                      autoFocus
                    />
                  </div>
                  <label htmlFor={`${titleId}-email`} className={styles.fieldLabel}>Email address</label>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <Mail size={18} className="text-gray-500" />
                    <input
                      type="email"
                      name="email"
                      id={`${titleId}-email`}
                      placeholder="Email"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setEmail(event.target.value)}
                      value={email}
                      autoComplete="email"
                      disabled={loading}
                      required
                    />
                  </div>
                  <label htmlFor={`${titleId}-password`} className={styles.fieldLabel}>Password · at least 6 characters</label>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <Lock size={18} className="text-gray-500" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      id={`${titleId}-password`}
                      placeholder="Password"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setPassword(event.target.value)}
                      value={password}
                      autoComplete="new-password"
                      disabled={loading}
                      minLength={6}
                      required
                    />
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer text-gray-500 transition hover:text-black"
                      onClick={() => setShowPassword((visible) => !visible)}
                      disabled={loading}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <fieldset disabled={loading}>
                    <legend className="mb-2 text-sm font-medium">
                      Receive your verification code via
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                      {(["email", "whatsapp"] as const).map((method) => (
                        <label
                          key={method}
                          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-3 text-xs sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${channel === method ? "border-black bg-gray-100" : "border-black/20"}`}
                        >
                          <input
                            type="radio"
                            name="verification-method"
                            value={method}
                            checked={channel === method}
                            onChange={() => setChannel(method)}
                          />
                          {method === "email" ? "Email" : "WhatsApp"}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {channel !== "email" && (
                    <label className="block text-sm font-medium">
                      Mobile number
                      <input
                        aria-label="Mobile number"
                        type="tel"
                        autoComplete="tel"
                        placeholder="+49 151 23456789"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        disabled={loading}
                        required
                        maxLength={25}
                        className="mt-2 w-full rounded-xl border border-black/20 px-4 py-3 text-sm outline-none"
                      />
                      <span className="mt-2 block text-xs font-normal text-gray-500">
                        Include your country code. We’ll use this number for phone verification and password recovery.
                      </span>
                    </label>
                  )}
                  {err && (
                    <p className="text-sm text-red-600" role="alert">
                      {err}
                    </p>
                  )}
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={loading}
                  >
                    {pendingAction === "signup" ? (
                      <>
                        <CircleDashed size={18} className="animate-spin" />
                        <span className="ml-2">Sending code…</span>
                      </>
                    ) : (
                      "Send verification code"
                    )}
                  </button>
                </form>
                <p className={styles.next}><strong>What happens next?</strong>{" "}{role === "partner" ? "Verify your account, then add your vehicle, documents, and payout details. You can accept trips once approved." : "Verify your account, then choose a vehicle and plan your first trip."}</p>
                <p className="mt-6 text-center text-sm text-gray-500">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchStep("login")}
                    disabled={loading}
                    className="cursor-pointer font-medium text-black hover:underline"
                  >
                    Login
                  </button>
                </p>
              </motion.div>
            )}
            {step === "otp" && (
              <motion.div
                key="otp"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
              >
                <h2 className="text-xl font-semibold">
                  {challenge?.channel !== "email"
                    ? "Verify Phone"
                    : "Verify Email"}
                </h2>
                <p className="mt-2 text-sm text-gray-500">
                  Enter the 6-digit code sent by{" "}
                  {challenge?.channel === "whatsapp" ? "WhatsApp" : "email"} to{" "}
                  {challenge?.destination}. The code expires in 10 minutes.
                </p>
                {purpose === "signup" && <p className={styles.next}><strong>{role === "partner" ? "Your partner account is almost ready." : "Your first ride is one step closer."}</strong>{" "}{role === "partner" ? "Next, we’ll help you set up your vehicle." : "After verification, you can start booking."}</p>}
                <form onSubmit={handleVerifyOtp}>
                  <div className="mt-6 flex justify-between gap-2">
                    {otp.map((digit, i) => (
                      <input
                        key={i}
                        id={`otp-${i}`}
                        value={digit}
                        maxLength={6}
                        onPaste={(event) => {
                          const code = event.clipboardData
                            .getData("text")
                            .trim();
                          if (/^\d{6}$/.test(code)) {
                            event.preventDefault();
                            handleChangeOtp(0, code);
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Backspace" && !digit && i > 0)
                            document.getElementById(`otp-${i - 1}`)?.focus();
                        }}
                        inputMode="numeric"
                        autoComplete={i === 0 ? "one-time-code" : "off"}
                        aria-label={`OTP digit ${i + 1}`}
                        className="h-12 min-w-0 w-full flex-1 rounded-xl border border-black/20 bg-white text-center text-lg font-semibold outline-none"
                        onChange={(event) =>
                          handleChangeOtp(i, event.target.value)
                        }
                        disabled={loading}
                        autoFocus={i === 0}
                      />
                    ))}
                  </div>
                  {expired && (
                    <p className="mt-3 text-sm text-amber-700" role="status">
                      Your code has expired. Request a new code below.
                    </p>
                  )}
                  {err && (
                    <p className="mt-4 text-sm text-red-600" role="alert">
                      {err}
                    </p>
                  )}
                  <button
                    type="submit"
                    className={`mt-6 ${styles.primary}`}
                    disabled={loading}
                  >
                    {pendingAction === "verify" ? (
                      <>
                        <CircleDashed size={18} className="animate-spin" />
                        <span className="ml-2">Verifying…</span>
                      </>
                    ) : purpose === "signup" ? (
                      "Verify and Create Account"
                    ) : (
                      "Verify and Sign In"
                    )}
                  </button>
                </form>
                <div className="mt-4 flex justify-between gap-3 text-sm">
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={loading || seconds > 0}
                    className="font-medium underline disabled:opacity-50 cursor-pointer"
                  >
                    {pendingAction === "resend"
                      ? "Sending…"
                      : seconds > 0
                        ? `Resend in ${seconds}s`
                        : "Resend code"}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setChallenge(null);
                      switchStep(purpose);
                    }}
                    className="font-medium underline cursor-pointer"
                  >
                    Change details or method
                  </button>
                </div>
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default AuthModal;
