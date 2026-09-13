"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Banknote, Check, CheckCircle2, ChevronDown, CreditCard, Info, LoaderCircle, LockKeyhole, MapPin, Navigation, Route, ShieldCheck, X } from "lucide-react";
import VehicleIcon from "@/features/user/components/VehicleIcon";
import { VEHICLE_OPTIONS } from "@/features/user/booking";
import { rideApi } from "../client";
import type { RideView } from "../types";
import { fare } from "./RideDetails";
import RideChat from "./RideChat";
import styles from "./checkout.module.css";
import { journeyLabels } from "../journey";

type Props = { ride: RideView; onChange: (ride: RideView) => void; onBusyChange?: (busy: boolean) => void };
export default function Checkout({ ride, onChange, onBusyChange }: Props) {
  const [method, setMethod] = useState<"cash" | "card">(ride.paymentMethod || "cash");
  const [online, setOnline] = useState<boolean | null>(null);
  const [configError, setConfigError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const paymentHeading = useRef<HTMLHeadingElement>(null);
  const confirmed = !!ride.checkoutConfirmedAt;
  const completed = ride.status === "completed";
  const paid = ride.paymentStatus === "paid";
  const vehicle = VEHICLE_OPTIONS.find(option => option.id === ride.vehicleType);
  const hasFare = typeof ride.estimatedFare === "number" && Number.isFinite(ride.estimatedFare) && ride.estimatedFare >= 0;
  const hasBreakdown = typeof ride.baseFare === "number" && typeof ride.pricePerKm === "number";

  useEffect(() => { if (confirmed) paymentHeading.current?.focus(); }, [confirmed]);

  useEffect(() => {
    if (confirmed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let active = true;
    rideApi<{ onlineAvailable: boolean }>(`/api/rides/${ride.id}/checkout`, undefined, "GET", controller.signal)
      .then(data => { if (active) { setOnline(data.onlineAvailable); setConfigError(""); } })
      .catch(() => { if (active) setConfigError("We couldn’t check online payment availability."); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [ride.id, confirmed, attempt]);

  async function submit(action: "confirm" | "cancel") {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); onBusyChange?.(true);
    try {
      const result = action === "cancel"
        ? await rideApi<{ ride: RideView }>(`/api/rides/${ride.id}`, { action: "cancel" })
        : await rideApi<{ ride: RideView; url?: string }>(`/api/rides/${ride.id}/checkout`, { method }, "POST");
      if ("url" in result && typeof result.url === "string" && result.url) {
        const destination = new URL(result.url);
        if (destination.protocol !== "https:" || destination.hostname !== "checkout.stripe.com") throw new Error("We couldn’t open secure payment. Please try again.");
        window.location.assign(destination.href);
      }
      onChange(result.ride);
      dialog.current?.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn’t update your booking. Please try again.");
      dialog.current?.close();
    } finally { lock.current = false; setBusy(false); onBusyChange?.(false); }
  }

  return <div className={styles.checkout}>
    <div className={styles.statusBar}><span className={styles.statusDot} /><strong>{ride.status === "completed" ? "Your trip is complete" : journeyLabels[ride.journeyStage ?? "accepted"]}</strong><span className={styles.statusHint}>{ride.status === "completed" ? "Finish your payment below" : ride.journeyStage === "in_progress" ? "Pickup verified" : "Your ride is reserved"}</span></div>
    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby="ride-summary-title">
        <div className={styles.cardHeading}><div><p className={styles.eyebrow}>SELECTED VEHICLE</p><h2 id="ride-summary-title">{vehicle?.label || ride.vehicleType}</h2><p className={styles.muted}>{vehicle?.description || "Your selected ride"}</p></div><div className={styles.vehicleIcon}><VehicleIcon type={vehicle?.id || ""} size={29} /></div></div>
        <div className={styles.route}>
          <div className={styles.stop}><span className={styles.pickupDot} /><div><small>PICKUP</small><p dir="auto">{ride.pickup.text}</p></div><MapPin size={16} /></div>
          <div className={styles.stop}><span className={styles.dropDot} /><div><small>DROP-OFF</small><p dir="auto">{ride.drop.text}</p></div><Navigation size={16} /></div>
        </div>
        <div className={styles.distance}><Route size={15} /><span>{ride.distanceKm.toFixed(1)} km journey</span><span>One-way trip</span></div>
        <div className={styles.partner}><div className={styles.avatar}>{(ride.partnerName || "Partner").split(" ").map(name => name[0]).slice(0, 2).join("")}</div><div><small>YOUR PARTNER</small><strong>{ride.partnerName || "Your assigned partner"}</strong><p>{ride.vehicleModel || vehicle?.label}{ride.vehicleNumber && <> · <span className={styles.plate}>{ride.vehicleNumber}</span></>}</p></div><ShieldCheck size={21} /></div>
        <details className={styles.breakdown}><summary>Fare breakdown<ChevronDown size={15} /></summary><dl>
          {hasBreakdown ? <><div><dt>Base fare</dt><dd>{fare(ride.baseFare!)}</dd></div><div><dt>Distance · {ride.distanceKm.toFixed(1)} km × {fare(ride.pricePerKm!)}</dt><dd>{fare(ride.distanceKm * ride.pricePerKm!)}</dd></div></> : <div><dt>Base fare + distance</dt><dd>{hasFare ? fare(ride.estimatedFare!) : "Pending"}</dd></div>}
          <div><dt>Waiting, if applicable</dt><dd>{fare(ride.waitingCharge ?? 0)}/min</dd></div>
        </dl><p>Waiting and any additional charges are excluded from this estimate and settled separately with your partner.</p></details>
        <div className={styles.total}><div><p className={styles.eyebrow}>ESTIMATED TOTAL</p><p>Includes base fare + distance</p></div><div className={styles.amount}>{hasFare ? fare(ride.estimatedFare!) : "Pending"}<small>USD</small></div></div>
        <RideChat ride={ride} role="user" />
      </section>

      <section className={`${styles.card} ${styles.paymentCard}`} aria-labelledby="payment-title">
        {confirmed ? <>
          <div className={styles.confirmationIcon}><Check size={27} /></div><p className={styles.eyebrow}>BOOKING CONFIRMED</p><h2 id="payment-title" ref={paymentHeading} tabIndex={-1} className={styles.paymentTitle}>You’re all set.</h2>
          <p className={styles.confirmationText}>{paid ? "Your online payment is confirmed. Your partner has your pickup details and contact number." : "Your cash payment choice is saved. Pay your partner directly when your trip is complete."}</p>
          <div className={styles.confirmationAmount}><span>{paid ? "Paid online" : "Estimated cash fare"}</span><strong>{fare(ride.paymentAmount ?? ride.estimatedFare ?? 0)}</strong><small>{paid ? "Payment received in USD" : "Due after your ride · USD"}</small></div>
          <div className={styles.info}><Info size={16} /><p>Waiting and additional charges, if any, are settled separately with your partner.</p></div>
          <Link href="/user/trips" className={styles.primary}>My trips<ArrowRight size={17} /></Link>
          <p className={styles.security}><CheckCircle2 size={14} />Your trip status updates automatically</p>
        </> : <>
          <p className={styles.eyebrow}>ALMOST THERE</p><h2 id="payment-title" className={styles.paymentTitle}>Select payment method</h2><p className={styles.paymentSubtitle}>{completed ? "Finish checkout for your completed journey." : "One last step before you’re on your way."}</p>
          {ride.paymentStatus === "pending" && <p role="status" className={styles.returnNotice}>Your online payment isn’t confirmed yet. Continue online or choose cash below. We’ll check for a completed payment before making any changes.</p>}
          <form onSubmit={event => { event.preventDefault(); void submit("confirm"); }}>
            <fieldset className={styles.methods} disabled={busy}><legend className={styles.srOnly}>Payment method</legend>
              <label className={styles.method}><input type="radio" name="payment-method" value="cash" checked={method === "cash"} onChange={() => { setMethod("cash"); setError(""); }} /><span className={styles.methodBody}><span className={styles.methodIcon}><Banknote size={21} /></span><span><strong>Cash</strong><small>Pay your partner after the ride</small></span><span className={styles.radio}>{method === "cash" && <Check size={12} />}</span></span></label>
              <label className={styles.method} data-disabled={online !== true}><input type="radio" name="payment-method" value="card" disabled={online !== true} checked={method === "card"} onChange={() => { setMethod("card"); setError(""); }} /><span className={styles.methodBody}><span className={styles.methodIcon}><CreditCard size={21} /></span><span><strong>Online payment</strong><small>{online === null ? "Checking availability…" : online ? "Credit or debit card · Secure checkout" : "Currently unavailable"}</small></span><span className={styles.radio}>{method === "card" && <Check size={12} />}</span></span></label>
            </fieldset>
            {configError && <p className={styles.configError}>{configError} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
            <div className={styles.paymentInfo}><span className={styles.infoIcon}>{method === "cash" ? <Banknote size={18} /> : <LockKeyhole size={17} />}</span><div><strong>{method === "cash" ? completed ? "Pay your partner directly" : "Nothing to pay now" : "Secure payment, in dollars"}</strong><p>{method === "cash" ? completed ? "Save your cash choice below and settle the fare directly with your partner." : "Keep the fare ready and pay your partner at the end of your journey." : "You’ll continue to Stripe to enter your card details and complete payment in USD."}</p></div></div>
            <div className={styles.due}><span>{method === "cash" ? completed ? "Cash due to partner" : "Due now" : "Pay now"}</span><strong>{method === "cash" && !completed ? "$0.00" : hasFare ? fare(ride.estimatedFare!) : "Pending"}</strong></div>
            <button className={styles.primary} type="submit" disabled={busy || !hasFare || (method === "card" && online !== true)}>{busy ? <><LoaderCircle size={17} className={styles.spinner} />Processing…</> : <>{method === "cash" ? "Confirm booking" : "Proceed to payment"}<ArrowRight size={17} /></>}</button>
            <p className={styles.security}><LockKeyhole size={13} />{method === "cash" ? "Your payment choice is saved securely" : "Encrypted payment powered by Stripe"}</p>
          </form>
          <div className={styles.policy}><Info size={14} /><p>{completed ? "Your trip summary will show your saved payment choice. Cash collection is arranged directly with your partner." : "Your partner has your pickup details. You can cancel before pickup; online payments for cancelled trips are refunded."}</p></div>
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </section>
    </div>
    <div className={styles.bottomRow}><span><ShieldCheck size={16} />Your journey, with peace of mind.</span>{ride.status === "accepted" && ride.journeyStage !== "in_progress" && <button className={styles.cancel} disabled={busy} onClick={() => dialog.current?.showModal()}>Cancel request</button>}</div>
    <dialog className={styles.dialog} ref={dialog} aria-labelledby="cancel-title" aria-describedby="cancel-description"><button className={styles.closeDialog} aria-label="Close cancellation dialog" disabled={busy} onClick={() => dialog.current?.close()}><X size={19} /></button><h2 id="cancel-title">Cancel this trip?</h2><p id="cancel-description">Your partner will be notified and this reservation will end.{ride.paymentMethod === "card" ? " Any completed online payment will be refunded to the original payment method." : " You won’t be charged for this cash booking."}</p><div className={styles.dialogActions}><button autoFocus className={styles.primary} disabled={busy} onClick={() => dialog.current?.close()}>Keep my trip</button><button className={styles.cancelConfirm} disabled={busy} onClick={() => void submit("cancel")}>{busy ? "Cancelling…" : "Yes, cancel trip"}</button></div></dialog>
  </div>;
}
