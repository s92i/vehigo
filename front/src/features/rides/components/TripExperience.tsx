"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import FlowSteps from "@/features/user/components/FlowSteps";
import type { RideView } from "../types";
import RiderRequest from "./RiderRequest";
import styles from "./trip-history.module.css";

export default function TripExperience({ id }: { id: string }) {
  const [status, setStatus] = useState<RideView["status"]>();
  const update = useCallback((ride: RideView) => setStatus(ride.status), []);
  return <main className={styles.experience}>
    <header className={styles.flowHeader}><Link className={styles.brand} href="/">VEHIGO</Link><FlowSteps step={3} completed={status === "completed"} /></header>
    <div className={styles.experienceBody}>
      {status !== "completed" && <div className={styles.pageHeading}><p className={styles.eyebrow}>STEP 3 OF 3</p><h1>Your trip</h1><p>Follow your request here. Your trip summary will appear when your partner completes the journey.</p></div>}
      <RiderRequest key={id} rideId={id} historyOnly onRideChange={update} />
      {status !== "completed" && <Link className={styles.secondary} href="/user/trips">My trips</Link>}
    </div>
  </main>;
}
