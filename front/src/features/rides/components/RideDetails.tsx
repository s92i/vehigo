import type { RideView } from "../types";
import styles from "./rides.module.css";
import { journeyLabels } from "../journey";

export const fare = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
export default function RideDetails({ ride }: { ride: RideView }) {
  return <div className={styles.request}>
    <h3>{ride.vehicleType === "loading" ? "Cargo" : ride.vehicleType.charAt(0).toUpperCase() + ride.vehicleType.slice(1)} trip · {ride.distanceKm.toFixed(1)} km</h3>
    {ride.status === "accepted" && <p><strong>{journeyLabels[ride.journeyStage ?? "accepted"]}</strong></p>}
    <p><small>PICKUP</small><br />{ride.pickup.text}</p>
    <p><small>DROP-OFF</small><br />{ride.drop.text}</p>
    {ride.pickupDistanceKm !== undefined && <p><strong>{ride.pickupDistanceKm.toFixed(1)} km from your location</strong></p>}
    {ride.estimatedFare !== undefined && <p>Estimated fare: <strong>{fare(ride.estimatedFare)}</strong><br /><small>USD · Waiting: {fare(ride.waitingCharge ?? 0)}/min. Additional charges excluded.</small></p>}
    {ride.partnerName && <p>{ride.partnerName} · {ride.vehicleModel} · {ride.vehicleNumber}</p>}
    {ride.paymentMethod && <p><strong>{ride.paymentStatus === "paid" ? "Paid online" : ride.paymentStatus === "refunded" ? "Online payment refunded" : ride.paymentStatus === "refund_pending" ? "Payment cancellation or refund processing" : ride.paymentMethod === "cash" ? "Cash · Pay after the ride" : "Online payment pending"}</strong>{ride.paymentStatus === "refund_pending" && <><br /><small>We’re checking with the payment provider. Any completed charge will be refunded to the original payment method.</small></>}</p>}
    {ride.contact && <p><a href={`tel:${ride.contact}`}>Call rider: {ride.contact}</a></p>}
  </div>;
}
