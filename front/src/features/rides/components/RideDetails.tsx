import type { RideView } from "../types";
import styles from "./rides.module.css";

export const fare = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
export default function RideDetails({ ride }: { ride: RideView }) {
  return <div className={styles.request}>
    <h3>{ride.vehicleType === "loading" ? "Cargo" : ride.vehicleType.charAt(0).toUpperCase() + ride.vehicleType.slice(1)} trip · {ride.distanceKm.toFixed(1)} km</h3>
    <p><small>PICKUP</small><br />{ride.pickup.text}</p>
    <p><small>DROP-OFF</small><br />{ride.drop.text}</p>
    {ride.pickupDistanceKm !== undefined && <p><strong>{ride.pickupDistanceKm.toFixed(1)} km from your location</strong></p>}
    {ride.estimatedFare !== undefined && <p>Estimated fare: <strong>{fare(ride.estimatedFare)}</strong><br /><small>USD · Waiting: {fare(ride.waitingCharge ?? 0)}/min. Additional charges excluded.</small></p>}
    {ride.partnerName && <p>{ride.partnerName} · {ride.vehicleModel} · {ride.vehicleNumber}</p>}
    {ride.contact && <p><a href={`tel:${ride.contact}`}>Call rider: {ride.contact}</a></p>}
  </div>;
}
