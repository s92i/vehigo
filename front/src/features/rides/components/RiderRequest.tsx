"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { rideApi } from "../client";
import type { RideView } from "../types";
import { needsCheckout } from "../types";
import type { BookingDraft } from "@/features/user/booking";
import RideDetails from "./RideDetails";
import TripCompletion from "./TripCompletion";
import Checkout from "./Checkout";
import RideChat from "./RideChat";
import RideJourney from "./RideJourney";
import styles from "./rides.module.css";

const messages = {
  pending: "Request sent · Waiting for a nearby partner",
  accepted: "Your partner accepted the trip",
  completed: "Trip completed",
  cancelled: "Trip cancelled",
  expired: "No partner accepted in time",
};

export default function RiderRequest({ trip, routeReady, historyOnly = false, activeOnly = false, rideId, onBooked, onRideChange, checkout = false }: {
  trip?: BookingDraft; routeReady?: boolean; historyOnly?: boolean; activeOnly?: boolean; rideId?: string;
  onBooked?: (ride: RideView) => void; onRideChange?: (ride: RideView) => void;
  checkout?: boolean;
}) {
  const [ride, setRide] = useState<RideView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  const version = useRef(0);
  const mutating = useRef(false);
  const trackedRide = useRef<string | null>(null);
  const isBooking = !!trip;
  const awaitingPayment = ride?.paymentStatus === "pending" || ride?.paymentStatus === "refund_pending";
  useEffect(() => {
    const requestVersion = version;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (mutating.current) { timer = setTimeout(poll, 5000); return; }
      const current = ++version.current;
      let ended = false;
      try {
        let next: RideView | null = rideId
          ? (await rideApi<{ ride: RideView }>(`/api/rides/${rideId}`)).ride
          : (await rideApi<{ rides: RideView[] }>("/api/rides")).rides[0] ?? null;
        // A previous completed trip must never prevent a fresh booking.
        if (isBooking && next && next.status !== "pending" && next.status !== "accepted" && next.id !== trackedRide.current) next = null;
        if (!disposed && current === version.current) {
          setRide(next); setError(""); setLoaded(true);
          if (next) {
            onRideChange?.(next);
            const active = next.status === "pending" || next.status === "accepted";
            if (active) trackedRide.current = next.id;
            if (active) onBooked?.(next);
            ended = !!rideId && !active && next.paymentStatus !== "pending" && next.paymentStatus !== "refund_pending";
          }
        }
      } catch (cause) { if (!disposed && current === version.current) { setError(cause instanceof Error ? cause.message : "Unable to load your request."); setLoaded(true); } }
      finally { if (!disposed && !ended) timer = setTimeout(poll, 5000); }
    }
    void poll();
    return () => { disposed = true; ++requestVersion.current; clearTimeout(timer); };
  }, [rideId, onBooked, onRideChange, isBooking, awaitingPayment]);

  async function act(action: "request" | "cancel") {
    if (mutating.current) return;
    mutating.current = true; setBusy(true); setError(""); ++version.current;
    try {
      key.current ??= crypto.randomUUID();
      const data = action === "request"
        ? await rideApi<{ ride: RideView }>("/api/rides", { ...trip, requestKey: key.current }, "POST")
        : await rideApi<{ ride: RideView }>(`/api/rides/${ride!.id}`, { action: "cancel" });
      ++version.current; setRide(data.ride); key.current = null;
      trackedRide.current = data.ride.id;
      onRideChange?.(data.ride);
      if (action === "request") onBooked?.(data.ride);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to send your request."); }
    finally { mutating.current = false; setBusy(false); }
  }
  const active = ride?.status === "pending" || ride?.status === "accepted";
  if (activeOnly && !active && !error) return null;
  if (historyOnly && !ride && !error) return rideId ? <p role="status" className={styles.muted}>Loading your trip…</p> : null;
  if (checkout && ride && needsCheckout(ride)) return <>
    {error && <p role="alert" className={styles.error}>{error} We’ll keep trying to update your trip.</p>}
    <RideJourney key={ride.id} ride={ride} />
    <Checkout ride={ride} onBusyChange={value => { mutating.current = value; ++version.current; }} onChange={next => { ++version.current; setRide(next); onRideChange?.(next); }} />
  </>;
  if (ride?.status === "completed") return <TripCompletion ride={ride} />;
  return <section className={styles.panel} aria-label="Trip request">
    <p className={styles.eyebrow}>YOUR TRIP</p>
    <div className={styles.heading}><h2>{ride ? messages[ride.status] : rideId ? "Trip status" : "Ready to request your trip?"}</h2></div>
    <p role="status" className={styles.muted}>{!loaded ? "Checking your requests…" : ride?.status === "pending"
      ? `Matching partners within 10 km of your pickup can now see your request. It expires at ${new Date(ride.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Keep this page open for updates.`
      : ride?.status === "accepted" ? "Your partner has your contact number and pickup details. The estimated fare is shown below."
      : ride?.status === "cancelled" ? "This trip was cancelled. You can plan another trip whenever you’re ready."
      : ride?.status === "expired" ? "No partner accepted this request in time. You can try again with a new trip."
      : rideId ? "Your saved trip details will appear here once loaded." : "Send a request to available partners with your selected vehicle type. Searching for vehicles alone does not notify a driver."}</p>
    {ride && <RideDetails ride={ride} />}
    {ride && <RideChat ride={ride} role="user" />}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.actions}>
      {active ? ride?.journeyStage !== "in_progress" && <button className={styles.secondary} disabled={busy} onClick={() => void act("cancel")}>{busy ? "Updating…" : "Cancel request"}</button>
        : !historyOnly && <button className={styles.button} disabled={busy || !loaded || !routeReady || !trip || !!error} onClick={() => void act("request")}>{busy ? "Sending request…" : ride ? "Request a new trip" : "Request trip"}</button>}
      {historyOnly && !active && <a className={styles.button} href="/user/book">Plan another trip</a>}
      {activeOnly && active && <Link className={styles.button} href={`/user/trips/${ride.id}`}>View current trip</Link>}
    </div>
    {!historyOnly && !active && <p className={styles.muted}>Requests stay open for 10 minutes, including if a partner comes online later. The accepting partner’s current fares determine the estimate. You can cancel before pickup.</p>}
  </section>;
}
