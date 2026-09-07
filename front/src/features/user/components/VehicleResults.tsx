"use client";

import Link from "next/link";
import { LoaderCircle, RefreshCw, SearchX, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import styles from "./search.module.css";
import VehicleIcon from "./VehicleIcon";

type Vehicle = { id: string; model: string; baseFare: number; pricePerKm: number; waitingCharge: number; currency: "USD" };
type Result = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; vehicles: Vehicle[] };
const money = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

export default function VehicleResults({ type, distanceKm, editHref }: { type: VehicleType; distanceKm: number; editHref: string }) {
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setResult({ status: "loading" }); setAttempt(value => value + 1); };

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let active = true;
    async function search() {
      try {
        const response = await fetch(`/api/user/vehicles?type=${type}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 401 ? "Your session has expired. Sign in again to view vehicles." : "We couldn’t load vehicles. Please try again.");
        const data = await response.json();
        if (!Array.isArray(data.vehicles)) throw new Error("We couldn’t load vehicles. Please try again.");
        if (active) setResult({ status: "ready", vehicles: data.vehicles });
      } catch (error) {
        if (active) setResult({ status: "error", message: error instanceof Error && error.name !== "AbortError" ? error.message : "The search took too long. Please try again." });
      } finally { clearTimeout(timeout); }
    }
    void search();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [type, attempt]);

  return <section className={styles.results} aria-label="Vehicle results" aria-live="polite" aria-busy={result.status === "loading"}>
    <div className={styles.resultsHeader}><strong>{result.status === "ready" ? `${result.vehicles.length} matching ${result.vehicles.length === 1 ? "listing" : "listings"}` : "Matching listings"}</strong><button type="button" onClick={retry} disabled={result.status === "loading"}><RefreshCw size={12} /> Refresh</button></div>
    {result.status === "loading" ? <div className={styles.loading}><LoaderCircle size={18} className={styles.spinner} /> Looking for vehicles…</div>
      : result.status === "error" ? <div className={styles.empty}><div className={styles.emptyIcon}><WifiOff size={22} /></div><h2>Unable to load vehicles</h2><p>{result.message}</p><button className={styles.secondary} onClick={retry}>Try again</button></div>
      : result.vehicles.length === 0 ? <div className={styles.empty}><div className={styles.emptyIcon}><SearchX size={23} /></div><h2>No {type === "loading" ? "cargo" : type} listings yet</h2><p>There are no approved listings for your selected vehicle type right now. You can change it in your trip details; your route and contact number will be kept.</p><Link className={styles.secondary} href={`${editHref}#vehicle`}>Change vehicle type</Link></div>
      : <>
        {result.vehicles.toSorted((a, b) => (a.baseFare + a.pricePerKm * distanceKm) - (b.baseFare + b.pricePerKm * distanceKm)).map(vehicle => <article key={vehicle.id} className={styles.vehicleCard}>
          <div className={styles.vehicleCardTop}><VehicleIcon type={type} size={26} /><div><h3>{vehicle.model}</h3><p>Approved vehicle</p></div><div className={styles.price}>{money(vehicle.baseFare + vehicle.pricePerKm * distanceKm)}<small>Estimated · USD</small></div></div>
          <details><summary>Fare details</summary><p>Base fare: {money(vehicle.baseFare)}<br />Distance: {distanceKm.toFixed(1)} km × {money(vehicle.pricePerKm)}/km<br />Waiting: {money(vehicle.waitingCharge)}/min, if applicable.</p><p>Estimate excludes waiting and any additional charges. Pickup coverage and driver availability have not been confirmed.</p></details>
        </article>)}
        <p className={styles.summaryNote}>Pickup coverage and driver availability still need confirmation. Online ride requests aren’t available yet; no vehicle has been reserved.</p>
      </>}
  </section>;
}
