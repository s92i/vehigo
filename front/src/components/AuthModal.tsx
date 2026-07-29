"use client";

import axios from "axios";
import {
  CircleDashed,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { signIn } from "next-auth/react";
import Image from "next/image";
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useState,
} from "react";

type propType = {
  open: boolean;
  onClose: () => void;
};

type stepType = "login" | "signup";

const AuthModal = ({ open, onClose }: propType) => {
  const [step, setStep] = useState<stepType>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const switchStep = (nextStep: stepType) => {
    setErr("");
    setShowPassword(false);
    setStep(nextStep);
  };

  const submitLoginOnEnter = (
    event: ReactKeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const handleSignup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErr("");
    setLoading(true);

    try {
      await axios.post("/api/auth/register", {
        name,
        email: email.trim().toLowerCase(),
        password,
      });

      setPassword("");
      switchStep("login");
    } catch (error: unknown) {
      const message =
        axios.isAxiosError(error) &&
        typeof error.response?.data?.message === "string"
          ? error.response.data.message
          : "Something went wrong";

      setErr(message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErr("");

    if (!email.trim() || !password) {
      setErr("Email and password are required.");
      return;
    }

    setLoading(true);

    try {
      const result = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (result.error === "CredentialsSignin") {
        setErr("Invalid email or password.");
        return;
      }

      if (!result.ok || result.error) {
        setErr("Unable to sign in right now. Please try again.");
        return;
      }

      onClose();
    } catch {
      setErr("Unable to sign in right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErr("");
    setLoading(true);

    try {
      await signIn("google", { redirectTo: window.location.href });
    } catch {
      setErr("Unable to start Google sign-in. Please try again.");
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-90 flex items-center justify-center bg-black/80 px-4 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            exit={{ opacity: 0, scale: 0.95, y: 40 }}
            className="relative w-full max-w-md rounded-3xl border border-black/10 bg-white p-6 text-black shadow-[0_40px_100px_rgba(0,0,0,0.35)] sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <button
              type="button"
              className="absolute right-4 top-4 cursor-pointer text-gray-500 transition hover:text-black"
              onClick={onClose}
              aria-label="Close authentication dialog"
            >
              <X size={20} />
            </button>
            <div className="mb-6 text-center">
              <h1
                id={titleId}
                className="text-3xl font-extrabold tracking-widest"
              >
                VEHIGO
              </h1>
              <p className="mt-1 text-xs text-gray-500">
                Premium Vehicle Booking
              </p>
            </div>
            <button
              type="button"
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-black/20 text-sm font-semibold transition hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleGoogleLogin}
              disabled={loading}
            >
              <Image
                src="/google.png"
                alt=""
                width={20}
                height={20}
              />
              Continue with Google
            </button>
            <div className="my-6 flex items-center gap-4">
              <div className="h-px flex-1 bg-black/10" />
              <div className="text-xs text-gray-500">OR</div>
              <div className="h-px flex-1 bg-black/10" />
            </div>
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
                      required
                    />
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer text-gray-500 transition hover:text-black"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {err && (
                    <p className="text-sm text-red-600" role="alert">
                      {err}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-black font-semibold text-white transition hover:bg-gray-900 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={loading}
                  >
                    {loading ? (
                      <CircleDashed
                        size={18}
                        className="animate-spin"
                        aria-label="Signing in"
                      />
                    ) : (
                      "Login"
                    )}
                  </button>
                </form>
                <p className="mt-6 text-center text-sm text-gray-500">
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchStep("signup")}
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
                <h2 className="text-xl font-semibold">Create Account</h2>
                <form className="mt-5 space-y-4" onSubmit={handleSignup}>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <User size={18} className="text-gray-500" />
                    <input
                      type="text"
                      name="name"
                      placeholder="Full Name"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setName(event.target.value)}
                      value={name}
                      autoComplete="name"
                      required
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-black/20 px-4 py-3">
                    <Mail size={18} className="text-gray-500" />
                    <input
                      type="email"
                      name="email"
                      placeholder="Email"
                      className="w-full bg-transparent text-sm outline-none"
                      onChange={(event) => setEmail(event.target.value)}
                      value={email}
                      autoComplete="email"
                      required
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
                      value={password}
                      autoComplete="new-password"
                      minLength={6}
                      required
                    />
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer text-gray-500 transition hover:text-black"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {err && (
                    <p className="text-sm text-red-600" role="alert">
                      {err}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-black font-semibold text-white transition hover:bg-gray-900 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={loading}
                  >
                    {loading ? (
                      <CircleDashed
                        size={18}
                        className="animate-spin"
                        aria-label="Creating account"
                      />
                    ) : (
                      "Sign Up"
                    )}
                  </button>
                </form>
                <p className="mt-6 text-center text-sm text-gray-500">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchStep("login")}
                    className="cursor-pointer font-medium text-black hover:underline"
                  >
                    Login
                  </button>
                </p>
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default AuthModal;
