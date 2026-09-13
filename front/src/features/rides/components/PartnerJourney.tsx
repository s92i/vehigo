"use client";

import { useEffect, useState } from "react";
import { rideApi } from "../client";
import { journeyLabels } from "../journey";
import type { RideView } from "../types";
import { JourneySteps } from "./RideJourney";
import styles from "./journey.module.css";

export default function PartnerJourney({ ride, busy, onAction, actionError }: { ride: RideView; busy: boolean; onAction: (action: string, pin?: string) => Promise<void>; actionError?: string }) {
  const [pin, setPin] = useState("");
  const [tracking, setTracking] = useState("Connecting to GPS…");
  const [trackingError, setTrackingError] = useState(false);
  const [retry, setRetry] = useState(0);
  const stage = ride.journeyStage ?? "accepted";
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function publish() {
      try {
        const fix = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (!navigator.geolocation) return reject(new Error("GPS is unavailable in this browser."));
          navigator.geolocation.getCurrentPosition(resolve, error => reject(new Error(error.code === 1
            ? "Location permission is blocked. Allow it in your browser and device settings, then retry GPS."
            : error.code === 3 ? "Finding your location timed out. Check your device’s location service and retry GPS."
            : "Your device couldn’t determine its location. Check location services or try somewhere with a better signal.")), { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
        });
        if (stopped) return;
        await rideApi(`/api/rides/${ride.id}/location`, { position: [fix.coords.latitude, fix.coords.longitude], accuracy: fix.coords.accuracy, capturedAt: fix.timestamp, sentAt: Date.now() }, "PATCH", AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]));
        if (!stopped) { setTracking(fix.coords.accuracy > 150 ? "Approximate location shared with your rider. GPS accuracy is currently low." : "GPS location shared with your rider"); setTrackingError(false); }
      } catch (error) {
        if (!stopped) { setTracking(error instanceof Error && error.name === "TimeoutError" ? "Sharing your location timed out. Check your connection and retry GPS." : error instanceof Error ? error.message : "Location sharing is interrupted."); setTrackingError(true); }
      } finally { if (!stopped) timer = setTimeout(publish, 8000); }
    }
    void publish();
    return () => { stopped = true; controller.abort(); clearTimeout(timer); };
  }, [ride.id, retry]);

  return <section className={`${styles.panel} ${styles.partner}`} aria-label="Manage journey">
    <div className={styles.heading}><h3>{journeyLabels[stage]}</h3></div>
    <JourneySteps ride={ride} />
    <p className={trackingError ? styles.error : styles.muted} role="status">{tracking} {trackingError && <button className={styles.link} type="button" onClick={() => setRetry(value => value + 1)}>Retry GPS</button>}</p>
    <p className={styles.muted}>Keep this dashboard open for live tracking. Sharing continues during your assigned trip, even if you pause new requests, and stops when the trip ends. You can update your journey stage while GPS reconnects.</p>
    {actionError && <p role="alert" className={styles.error}>{actionError}</p>}
    {stage === "arrived" ? <form className={styles.form} onSubmit={event => { event.preventDefault(); void onAction("start", pin); }}>
      <label htmlFor="pickup-pin">Rider’s six-digit pickup PIN</label>
      <input id="pickup-pin" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} required disabled={busy} aria-describedby="pin-help" />
      <p id="pin-help" className={styles.muted}>Ask for the PIN when the rider is with you. Five attempts are allowed before a five-minute pause.</p>
      <button className={styles.button} disabled={busy || pin.length !== 6} type="submit">Verify PIN & start trip</button>
    </form> : <div className={styles.actions}><button className={styles.button} disabled={busy} onClick={() => void onAction(stage === "accepted" ? "on_way" : stage === "on_way" ? "arrive" : "complete")}>{stage === "accepted" ? "On my way" : stage === "on_way" ? "I’ve arrived" : "Complete trip"}</button></div>}
    {stage !== "in_progress" && <div className={styles.actions}><button className={styles.secondary} disabled={busy} onClick={() => void onAction("release")}>Cancel trip</button></div>}
  </section>;
}
