"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { journeyLabels, TRACKING_STALE_MS, type JourneyStage } from "../journey";
import type { RideView } from "../types";
import styles from "./journey.module.css";
import { usePickupArrival } from "../usePickupArrival";
import { formatDuration } from "@/features/user/trip";

const LiveTripMap = dynamic(() => import("./LiveTripMap"), { ssr: false, loading: () => <p className={styles.muted}>Loading trip map…</p> });
const steps = ["accepted", "on_way", "arrived", "in_progress", "completed"] as const;
const labels = ["Assigned", "On the way", "Arrived", "In progress", "Completed"];

export function JourneySteps({ ride }: { ride: RideView }) {
  const stage = ride.status === "completed" ? "completed" : ride.journeyStage ?? "accepted";
  const current = steps.indexOf(stage);
  return <ol className={styles.steps} aria-label="Journey progress">{steps.map((step, index) => <li key={step} data-reached={index <= current} aria-current={index === current ? "step" : undefined}>{labels[index]}</li>)}</ol>;
}

export default function RideJourney({ ride }: { ride: RideView }) {
  const [now, setNow] = useState(() => Date.now());
  const [observation, setObservation] = useState(() => ({ location: ride.driverLocation, receivedAt: Date.now() }));
  // Anchor the server-reported age to receipt on this device, whose clock may
  // differ. Updating this anchor does not remount or recenter the map.
  if (observation.location !== ride.driverLocation) setObservation({ location: ride.driverLocation, receivedAt: now });
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(timer); }, []);
  const stage: JourneyStage = ride.journeyStage ?? "accepted";
  const location = ride.driverLocation;
  const age = location ? typeof location.ageMs === "number"
    ? location.ageMs + Math.max(0, now - observation.receivedAt)
    : Math.max(0, now - Date.parse(location.updatedAt)) : Infinity;
  const stale = !Number.isFinite(age) || age > TRACKING_STALE_MS;
  const approximate = !!location && location.accuracy > 150;
  const arrival = usePickupArrival(ride.id, ride.status === "accepted" && stage === "on_way" && !!location && !stale && !approximate, now);
  if (ride.status !== "accepted") return null;
  return <section className={styles.panel} aria-label="Your journey">
    <div className={styles.heading}><div><p className={styles.eyebrow}>YOUR JOURNEY</p><h2 aria-live="polite">{journeyLabels[stage]}</h2></div><span className={styles.muted}>{ride.vehicleNumber}</span></div>
    <JourneySteps ride={ride} />
    {stage !== "in_progress" && <div className={styles.arrival} aria-label="Pickup arrival estimate" aria-live="polite">
      <div><p className={styles.eyebrow}>ARRIVAL AT PICKUP</p><strong className={styles.arrivalValue}>{stage === "arrived" ? "Your driver is at pickup" : stage !== "on_way" ? "Waiting for your driver to head out" : !location ? "Waiting for driver location" : stale ? "Arrival estimate paused" : approximate ? "Waiting for a more accurate location" : arrival.route ? arrival.route.durationMinutes < 1 ? "Less than 1 min" : `About ${formatDuration(arrival.route.durationMinutes)}` : arrival.loading ? "Calculating arrival…" : "Arrival estimate unavailable"}</strong></div>
      {stage === "on_way" && !stale && !approximate && arrival.route ? <div className={styles.arrivalDetails}><strong>Around {arrival.arrivalTime}</strong><span>{arrival.route.distanceKm < 1 ? `${Math.round(arrival.route.distanceKm * 1000)} m` : `${arrival.route.distanceKm.toFixed(1)} km`} by road to pickup</span></div> : null}
      <p className={styles.arrivalNote}>{stage === "arrived" ? "Meet your driver and share the pickup PIN when you’re together." : stage !== "on_way" ? "The estimate will appear when your driver is on the way and sharing GPS." : stale ? "We’ll update the estimate when fresh location updates resume." : approximate ? "Your driver’s current position is too imprecise for a reliable arrival estimate." : arrival.route ? "Estimated driving time · Does not include live traffic or stops. Updates automatically." : "The driver’s map location will continue updating whenever GPS is available."}</p>
      {stage === "on_way" && !!location && !stale && !approximate && !arrival.route && !arrival.loading && <button className={styles.link} onClick={arrival.retry}>Retry arrival estimate</button>}
    </div>}
    {stage !== "in_progress" && <div className={styles.pinBox}><div><strong>Pickup PIN</strong><p>Share this code with your driver only when you meet at pickup. It confirms the start of your trip.</p></div>{ride.pickupPin ? <span className={styles.pin} aria-label={`Pickup PIN: ${ride.pickupPin.split("").join(" ")}`}>{ride.pickupPin}</span> : <span className={styles.muted}>Loading PIN…</span>}</div>}
    {stage === "in_progress" && <p className={styles.muted}>Pickup verified. You’re on your way to {ride.drop.text}.</p>}
    <p className={styles.tracking} data-live={!!location && !stale && !approximate} role="status"><span className={styles.dot} />{!location ? "Waiting for your driver’s GPS location" : stale ? "Location updates paused · Showing last known position" : approximate ? "Approximate driver location · GPS accuracy is low" : "Live driver location"}</p>
    {location ? <><LiveTripMap ride={ride} stale={stale} approximate={approximate} route={arrival.route} /><p className={styles.muted}>Last updated {new Date(location.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} · Accuracy approximately {Math.round(location.accuracy)} m</p></> : <p className={styles.muted}>The map will appear when your driver shares a GPS position. Trip stages still update here.</p>}
  </section>;
}
