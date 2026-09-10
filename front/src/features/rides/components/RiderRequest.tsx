"use client";

import { useEffect, useRef, useState } from "react";
import { rideApi } from "../client";
import type { RideView } from "../types";
import type { BookingDraft } from "@/features/user/booking";
import RideDetails from "./RideDetails";
import styles from "./rides.module.css";

const messages = {
  pending: "Request sent · Waiting for a nearby partner",
  accepted: "Your partner accepted the trip",
  completed: "Trip completed",
  cancelled: "Trip cancelled",
  expired: "No partner accepted in time",
};

export default function RiderRequest({ trip, routeReady, historyOnly = false }: { trip?: BookingDraft; routeReady?: boolean; historyOnly?: boolean }) {
  const [ride, setRide] = useState<RideView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  const version = useRef(0);
  const mutating = useRef(false);
  useEffect(() => {
    const requestVersion = version;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (mutating.current) { timer = setTimeout(poll, 5000); return; }
      const current = ++version.current;
      try {
        const data = await rideApi<{ rides: RideView[] }>("/api/rides");
        if (!disposed && current === version.current) { setRide(data.rides[0] ?? null); setError(""); setLoaded(true); }
      } catch (cause) { if (!disposed && current === version.current) setError(cause instanceof Error ? cause.message : "Unable to load your request."); }
      finally { if (!disposed) timer = setTimeout(poll, 5000); }
    }
    void poll();
    return () => { disposed = true; ++requestVersion.current; clearTimeout(timer); };
  }, []);

  async function act(action: "request" | "cancel") {
    mutating.current = true; setBusy(true); setError(""); ++version.current;
    try {
      key.current ??= crypto.randomUUID();
      const data = action === "request"
        ? await rideApi<{ ride: RideView }>("/api/rides", { ...trip, requestKey: key.current }, "POST")
        : await rideApi<{ ride: RideView }>(`/api/rides/${ride!.id}`, { action: "cancel" });
      ++version.current; setRide(data.ride); key.current = null;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to send your request."); }
    finally { mutating.current = false; setBusy(false); }
  }
  const active = ride?.status === "pending" || ride?.status === "accepted";
  if (historyOnly && !ride && !error) return null;
  return <section className={styles.panel} aria-label="Trip request">
    <p className={styles.eyebrow}>YOUR TRIP</p>
    <div className={styles.heading}><h2>{ride ? messages[ride.status] : "Ready to request your trip?"}</h2></div>
    <p role="status" className={styles.muted}>{!loaded ? "Checking your requests…" : ride?.status === "pending"
      ? `Matching partners within 10 km of your pickup can now see your request. It expires at ${new Date(ride.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Keep this page open for updates.`
      : ride?.status === "accepted" ? "Your partner has your contact number and pickup details. The estimated fare is shown below."
      : "Send a request to available partners with your selected vehicle type. Searching for vehicles alone does not notify a driver."}</p>
    {ride && <RideDetails ride={ride} />}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.actions}>
      {active ? <button className={styles.secondary} disabled={busy} onClick={() => void act("cancel")}>{busy ? "Updating…" : "Cancel request"}</button>
        : !historyOnly && <button className={styles.button} disabled={busy || !loaded || !routeReady || !trip || !!error} onClick={() => void act("request")}>{busy ? "Sending request…" : ride ? "Request a new trip" : "Request trip"}</button>}
      {historyOnly && !active && <a className={styles.button} href="/user/book">Plan another trip</a>}
    </div>
    {!historyOnly && !active && <p className={styles.muted}>Requests stay open for 10 minutes, including if a partner comes online later. The accepting partner’s current fares determine the estimate. You can cancel before pickup.</p>}
  </section>;
}
