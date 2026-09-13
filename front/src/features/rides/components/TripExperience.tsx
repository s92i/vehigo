"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import FlowSteps from "@/features/user/components/FlowSteps";
import { needsCheckout, type RideView } from "../types";
import RiderRequest from "./RiderRequest";
import styles from "./checkout.module.css";

export default function TripExperience({ id }: { id: string }) {
  const [ride, setRide] = useState<RideView>();
  const status = ride?.status;
  const showCheckout = needsCheckout(ride);
  const followingTrip = ride?.status === "accepted" && !!ride.checkoutConfirmedAt;
  const update = useCallback((ride: RideView) => setRide(ride), []);
  return <main className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">VEHIGO</Link><FlowSteps step={3} completed={status === "completed" && !showCheckout} finalLabel={showCheckout ? "Checkout" : undefined} /></header>
    <div className={styles.body}>
      {(status !== "completed" || showCheckout) && <div className={styles.heading}><p className={styles.eyebrow}>BOOKING · STEP 3 OF 3</p><h1>{followingTrip ? "Your trip" : showCheckout ? "Checkout" : "Your trip"}</h1><p>{followingTrip ? "Follow your driver and journey progress below." : showCheckout ? status === "completed" ? "Your journey is complete. Review your fare and finish checkout." : "Review your ride, choose how to pay, and you’re ready to go." : status === "cancelled" || status === "expired" ? "This request has ended. Your trip details are saved below." : "Follow your request here. Checkout will appear when your partner accepts."}</p></div>}
      <RiderRequest key={id} rideId={id} historyOnly checkout onRideChange={update} />
      {status !== "completed" && status !== "accepted" && <Link className={styles.cancel} href="/user/trips">My trips</Link>}
    </div>
  </main>;
}
