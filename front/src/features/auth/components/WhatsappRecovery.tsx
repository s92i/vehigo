"use client";
import axios from "axios";
import { useEffect, useState, type FormEvent } from "react";

type Challenge = { challengeId: string; resendAt: string };
const input = "mt-2 w-full rounded-xl border border-black/20 px-4 py-3 text-sm";
export default function WhatsappRecovery({ onBack, onSignIn }: { onBack: () => void; onSignIn: () => void }) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!challenge) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((Date.parse(challenge.resendAt) - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);
  async function submit(event?: FormEvent, resend = false) {
    event?.preventDefault();
    if (busy) return;
    setError("");
    if (challenge && !resend && password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      if (!challenge || resend) {
        const { data } = await axios.post(resend ? "/api/auth/resend-otp" : "/api/auth/phone-recovery",
          resend ? { challengeId: challenge!.challengeId } : { email: email.trim().toLowerCase(), phone, channel: "whatsapp" });
        setChallenge(data); setOtp("");
      } else {
        await axios.post("/api/auth/reset-password-phone", { challengeId: challenge.challengeId, otp, password, confirmPassword });
        setPassword(""); setConfirmPassword(""); setOtp(""); setChallenge(null); setDone(true);
      }
    } catch (cause) {
      setError(axios.isAxiosError(cause) && typeof cause.response?.data?.message === "string" ? cause.response.data.message : "Unable to connect. Please try again.");
    } finally { setBusy(false); }
  }
  return <div className="mt-5 space-y-4">
    {done ? <>
      <p role="status">Your password has been reset.</p>
      <button type="button" className="w-full rounded-xl bg-black p-3 text-white" onClick={onSignIn}>Sign in with your new password</button>
    </> : <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-gray-600">{challenge ? "If these details match your account, a WhatsApp code was sent to your verified phone. It expires in 10 minutes." : "Enter your account email and the phone number you verified at signup."}</p>
      {!challenge ? <>
        <label className="block text-sm font-medium">Account email<input className={input} type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required disabled={busy} maxLength={254} /></label>
        <label className="block text-sm font-medium">Verified phone number<input className={input} type="tel" autoComplete="tel" placeholder="+49 151 23456789" value={phone} onChange={event => setPhone(event.target.value)} required disabled={busy} maxLength={25} /></label>
      </> : <>
        <label className="block text-sm font-medium">WhatsApp code<input className={input} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ""))} required disabled={busy} /></label>
        <label className="block text-sm font-medium">New password<input className={input} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required minLength={6} maxLength={72} disabled={busy} /></label>
        <label className="block text-sm font-medium">Confirm new password<input className={input} type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required minLength={6} maxLength={72} disabled={busy} /></label>
      </>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button className="w-full rounded-xl bg-black p-3 font-semibold text-white disabled:opacity-50" disabled={busy}>{busy ? "Please wait…" : challenge ? "Reset password" : "Send WhatsApp code"}</button>
      {challenge && <div className="flex justify-between gap-3 text-sm">
        <button type="button" disabled={busy || seconds > 0} onClick={() => submit(undefined, true)} className="underline disabled:opacity-50">{seconds > 0 ? `Resend in ${seconds}s` : "Resend code"}</button>
        <button type="button" disabled={busy} onClick={() => { setChallenge(null); setPassword(""); setConfirmPassword(""); setError(""); }} className="underline">Start again</button>
      </div>}
    </form>}
    <button type="button" onClick={onBack} disabled={busy} className="w-full text-sm underline">Use email recovery</button>
  </div>;
}
