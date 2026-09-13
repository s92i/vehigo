import Link from "next/link";
import { ArrowRight, Check, MapPin, Navigation } from "lucide-react";
import type { RideView } from "../types";
import { fare } from "./RideDetails";
import styles from "./trip-history.module.css";

export const tripDate = (value?: string) => value && !Number.isNaN(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable";

export default function TripCompletion({ ride }: { ride: RideView }) {
  return <section className={styles.completion} aria-label="Completed trip">
    <div className={styles.successIcon}><Check size={32} strokeWidth={2.5} /></div>
    <p className={styles.eyebrow}>JOURNEY COMPLETE</p>
    <h1>You’ve arrived.</h1>
    <p className={styles.intro}>Your trip is complete. Thanks for riding with Vehigo.</p>
    <div className={styles.receipt}>
      <div className={styles.receiptHeading}><div><h2>Trip summary</h2><p>{tripDate(ride.completedAt || ride.createdAt)}</p></div><span className={styles.status} data-status="completed">Completed</span></div>
      <div className={styles.route}><div><MapPin size={17} /><p><small>PICKUP</small>{ride.pickup.text}</p></div><div><Navigation size={17} /><p><small>DROP-OFF</small>{ride.drop.text}</p></div></div>
      <dl className={styles.facts}>
        <div><dt>Partner</dt><dd>{ride.partnerName || "Your partner"}</dd></div>
        <div><dt>Vehicle</dt><dd>{ride.vehicleModel || ride.vehicleType}{ride.vehicleNumber && <small>{ride.vehicleNumber}</small>}</dd></div>
        <div><dt>Route distance</dt><dd>{ride.distanceKm.toFixed(1)} km</dd></div>
        <div><dt>Trip reference</dt><dd className={styles.reference}>{ride.id}</dd></div>
        {ride.startedAt && <div><dt>Pickup verified</dt><dd>{tripDate(ride.startedAt)}</dd></div>}
      </dl>
      <div className={styles.total}><div><strong>Estimated trip fare</strong><p>USD · Excludes waiting and additional charges</p></div><b>{ride.estimatedFare === undefined ? "Unavailable" : fare(ride.estimatedFare)}</b></div>
      <p className={styles.note}>{ride.paymentStatus === "paid" ? `Paid online: ${fare(ride.paymentAmount ?? ride.estimatedFare ?? 0)} USD. Waiting and additional charges are settled separately.` : ride.paymentMethod === "cash" ? "Cash payment selected. Settle your fare and any waiting or additional charges directly with your partner. This summary does not confirm cash was collected." : "This is your saved fare estimate, not a payment receipt."}</p>
    </div>
    <div className={styles.completionActions}><Link href="/user/book" className={styles.primary}>Book another trip<ArrowRight size={16} /></Link><Link href="/user/trips" className={styles.secondary}>My trips</Link></div>
  </section>;
}
