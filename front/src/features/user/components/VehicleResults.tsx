"use client";

import Link from "next/link";
import { LoaderCircle, RefreshCw, SearchX, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import { isNearbyVehicle, NEARBY_RADIUS_KM, NEARBY_VEHICLE_LIMIT, type NearbyVehicle } from "@/features/user/nearby-vehicles";
import type { Coordinates } from "@/features/user/trip";
import styles from "./search.module.css";
import VehicleIcon from "./VehicleIcon";

type Result = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; vehicles: NearbyVehicle[] };
type Props = { type: VehicleType; pickupPosition: Coordinates; distanceKm?: number; editHref: string };
const money = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

export default function VehicleResults(props: Props) {
  // A new pickup or category clears old results immediately and cancels their request.
  return <NearbyResults key={`${props.type}:${props.pickupPosition.join(",")}`} {...props} />;
}

function NearbyResults({ type, pickupPosition, distanceKm, editHref }: Props) {
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [latitude, longitude] = pickupPosition;
  const fareDistanceKm = typeof distanceKm === "number" && Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : undefined;
  const retry = () => { setResult({ status: "loading" }); setAttempt(value => value + 1); };

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let active = true;
    async function search() {
      try {
        const response = await fetch("/api/vehicles/nearby", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude, longitude, vehicleType: type }),
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error(response.status === 401 ? "Your session has expired. Sign in again to view vehicles." : "We couldn’t load nearby vehicles. Please try again.");
        const data = await response.json() as { vehicles?: unknown } | null;
        if (!Array.isArray(data?.vehicles) || !data.vehicles.every(vehicle => isNearbyVehicle(vehicle) && vehicle.type === type)) {
          throw new Error("We couldn’t load nearby vehicles. Please try again.");
        }
        if (active) setResult({ status: "ready", vehicles: data.vehicles });
      } catch (error) {
        if (active) setResult({ status: "error", message: controller.signal.aborted ? "The search took too long. Please try again." : error instanceof Error && error.name !== "TypeError" ? error.message : "We couldn’t connect. Check your connection and try again." });
      } finally { clearTimeout(timeout); }
    }
    void search();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [type, latitude, longitude, attempt]);

  const vehicles = result.status === "ready" ? result.vehicles.toSorted((a, b) =>
    (fareDistanceKm === undefined ? 0 : (a.baseFare + a.pricePerKm * fareDistanceKm) - (b.baseFare + b.pricePerKm * fareDistanceKm))
    || a.pickupDistanceKm - b.pickupDistanceKm || a.id.localeCompare(b.id)) : [];

  return <section className={styles.results} aria-label="Vehicle results" aria-live="polite" aria-busy={result.status === "loading"}>
    <div className={styles.resultsHeader}><strong>{result.status === "ready" ? `${result.vehicles.length} nearby ${result.vehicles.length === 1 ? "vehicle" : "vehicles"}` : "Nearby vehicles"}</strong><button type="button" onClick={retry} disabled={result.status === "loading"}><RefreshCw size={12} /> Refresh</button></div>
    {result.status === "loading" ? <div className={styles.loading}><LoaderCircle size={18} className={styles.spinner} /> Looking for nearby vehicles…</div>
      : result.status === "error" ? <div className={styles.empty}><div className={styles.emptyIcon}><WifiOff size={22} /></div><h2>Unable to load nearby vehicles</h2><p>{result.message}</p><button className={styles.secondary} onClick={retry}>Try again</button></div>
      : result.vehicles.length === 0 ? <div className={styles.empty}><div className={styles.emptyIcon}><SearchX size={23} /></div><h2>No nearby {type === "loading" ? "cargo" : type} vehicles</h2><p>No online partners with an approved {type === "loading" ? "cargo vehicle" : type} were found within {NEARBY_RADIUS_KM} km of your pickup. Refresh to check again, or edit your trip to change the pickup or vehicle type.</p><Link className={styles.secondary} href={`${editHref}#vehicle`}>Change vehicle type</Link></div>
      : <>
        {vehicles.map(vehicle => <article key={vehicle.id} className={styles.vehicleCard}>
          <div className={styles.vehicleCardTop}><VehicleIcon type={type} size={26} /><div><h3>{vehicle.model}</h3><p>Online · {vehicle.pickupDistanceKm < 0.1 ? "Less than 0.1" : vehicle.pickupDistanceKm.toFixed(1)} km from pickup</p></div><div className={styles.price}>{fareDistanceKm === undefined ? <>Fare pending<small>Route needed</small></> : <>{money(vehicle.baseFare + vehicle.pricePerKm * fareDistanceKm)}<small>Estimated · USD</small></>}</div></div>
          <details><summary>Fare details</summary><p>Base fare: {money(vehicle.baseFare)}<br />{fareDistanceKm === undefined ? <>Distance rate: {money(vehicle.pricePerKm)}/km</> : <>Distance: {fareDistanceKm.toFixed(1)} km × {money(vehicle.pricePerKm)}/km</>}<br />Waiting: {money(vehicle.waitingCharge)}/min, if applicable.</p><p>Estimate excludes waiting and any additional charges.</p></details>
        </article>)}
        <p className={styles.summaryNote}>Showing up to {NEARBY_VEHICLE_LIMIT} closest matching vehicles within {NEARBY_RADIUS_KM} km{fareDistanceKm === undefined ? "." : ", sorted by estimated fare."} Pickup distances are straight-line estimates. Availability can change. Use Request trip above to notify matching partners; a vehicle is assigned when a partner accepts.</p>
      </>}
  </section>;
}
