"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, Check, Clock3, Info, LoaderCircle, MapPin, Navigation, Pencil, Phone, Route } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { bookingQuery, readBooking, validateBooking, VEHICLE_OPTIONS, type BookingDraft } from "@/features/user/booking";
import { formatDuration, parseDrivingRoute, type Coordinates, type RouteState } from "@/features/user/trip";
import FlowSteps from "@/features/user/components/FlowSteps";
import VehicleIcon from "@/features/user/components/VehicleIcon";
import VehicleResults from "@/features/user/components/VehicleResults";
import RiderRequest from "@/features/rides/components/RiderRequest";
import { NEARBY_RADIUS_KM } from "@/features/user/nearby-vehicles";
import styles from "@/features/user/components/search.module.css";

const SearchMap = dynamic(() => import("@/features/user/components/SearchMap"), {
  ssr: false,
  loading: () => <div className={styles.loading} role="status"><LoaderCircle size={20} className={styles.spinner} /> Loading your map…</div>,
});

type ValidTrip = BookingDraft & { vehicle: Exclude<BookingDraft["vehicle"], "">; pickup: { text: string; position: Coordinates }; drop: { text: string; position: Coordinates } };

function TripSearch({ trip }: { trip: ValidTrip }) {
  const [routeState, setRouteState] = useState<RouteState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const editHref = `/user/book?${bookingQuery(trip)}&edit=1`;
  const [pickupLat, pickupLon] = trip.pickup.position;
  const [dropLat, dropLon] = trip.drop.position;
  const selected = VEHICLE_OPTIONS.find(option => option.id === trip.vehicle)!;

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    async function loadRoute() {
      try {
        const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${pickupLon},${pickupLat};${dropLon},${dropLat}?overview=full&geometries=geojson&steps=false`, { signal: controller.signal });
        if (!response.ok) throw new Error("The route service is unavailable. Please try again.");
        const route = parseDrivingRoute(await response.json());
        if (active) setRouteState({ status: "ready", route });
      } catch (error) {
        if (active) setRouteState({ status: "error", message: error instanceof Error && error.name !== "AbortError" && error.name !== "TypeError" ? error.message : "We couldn’t connect to the route service. Check your connection and try again." });
      } finally { clearTimeout(timeout); }
    }
    void loadRoute();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [pickupLat, pickupLon, dropLat, dropLon, attempt]);

  const route = routeState.status === "ready" ? routeState.route : undefined;
  const retryRoute = () => { setRouteState({ status: "loading" }); setAttempt(value => value + 1); };

  return <main className={styles.page}>
    <header className={styles.flowHeader}><Link href="/" className={styles.wordmark}>VEHIGO</Link><FlowSteps step={2} editHref={editHref} /></header>
    <section className={styles.mapSection} aria-label="Your route">
      <SearchMap pickup={trip.pickup.text} drop={trip.drop.text} pickupPosition={trip.pickup.position} dropPosition={trip.drop.position} route={route} />
      <div className={styles.topbar}><Link href={editHref} className={styles.back} aria-label="Back to trip details"><ArrowLeft size={18} /></Link></div>
      <div className={styles.routeBadge} role="status">
        {route ? <><Navigation size={14} /><strong>{route.distanceKm.toFixed(1)} km</strong><span>~ {formatDuration(route.durationMinutes)}</span></>
          : routeState.status === "loading" ? <><LoaderCircle size={14} className={styles.spinner} /> Finding your route…</>
          : <><Info size={14} /> Route unavailable</>}
      </div>
    </section>

    <section className={styles.sheet} aria-label="Ride options"><div className={styles.content}>
      <div className={styles.tripCard}>
        <div className={styles.locations}>
          <div className={styles.location}><span className={styles.locationDot} aria-hidden="true" /><div><span className={styles.eyebrow}>Pickup</span><p className={styles.address}>{trip.pickup.text}</p></div></div>
          <div className={styles.location}><span className={styles.locationDot} aria-hidden="true" /><div><span className={styles.eyebrow}>Drop-off</span><p className={styles.address}>{trip.drop.text}</p></div></div>
        </div>
        <Link className={styles.secondary} href={editHref}><Pencil size={14} />Edit trip</Link>
      </div>
      <div className={styles.heading}><div><h1>{selected.label} options</h1><p>Online partners within {NEARBY_RADIUS_KM} km of your pickup. Compare estimated fares below.</p></div>{route && <span className={styles.routeReady}><Check size={13} />Route calculated</span>}</div>
      <div className={styles.columns}>
        <div>
          {routeState.status === "error" ? <div className={styles.routeError} role="alert"><div className={styles.emptyIcon}><Route size={24} /></div><h2>Let’s get your route back</h2><p>{routeState.message}</p><button className={styles.secondary} onClick={retryRoute}>Retry route</button><Link href={editHref} className={styles.inlineLink}>Edit locations</Link></div>
            : routeState.status === "loading" ? <div className={styles.routeError} role="status"><LoaderCircle size={24} className={styles.spinner} /><h2>Mapping your journey</h2><p>Calculating the road distance so your fare estimates are based on the actual route.</p></div>
            : null}
          <RiderRequest trip={trip} routeReady={!!route} />
          <VehicleResults type={trip.vehicle} pickupPosition={trip.pickup.position} distanceKm={route?.distanceKm} editHref={editHref} />
        </div>
        <aside className={styles.summary} aria-label="Trip summary">
          <div className={styles.summaryTitle}><h2>Your selection</h2><Link href={`${editHref}#vehicle`}>Change</Link></div>
          <div className={styles.chosenVehicle}><VehicleIcon type={trip.vehicle} size={25} /><div><strong>{selected.label}</strong><p>{selected.description}</p></div></div>
          <dl>
            <dt><Route size={14} />Distance</dt><dd>{route ? `${route.distanceKm.toFixed(1)} km` : "—"}</dd>
            <dt><Clock3 size={14} />Travel time</dt><dd>{route ? `~ ${formatDuration(route.durationMinutes)}` : "—"}</dd>
            <dt><Phone size={14} />Contact</dt><dd>•••• {trip.mobile.slice(-4)}</dd>
          </dl>
          <p className={styles.summaryNote}>Estimates use the driving route. Traffic, waiting time, and vehicle restrictions may affect your trip. Prices are in USD.</p>
        </aside>
      </div>
    </div></section>
  </main>;
}

function SearchPage() {
  const params = useSearchParams();
  const query = params.toString();
  const trip = useMemo(() => readBooking(new URLSearchParams(query)), [query]);
  const errors = validateBooking(trip);
  if (Object.keys(errors).length) {
    return <main className={`${styles.page} ${styles.invalid}`}><div><MapPin size={30} style={{ margin: "auto" }} /><h1>Complete your trip details</h1><p>{Object.values(errors)[0]} Your existing details are saved in the form.</p><Link className={styles.secondary} href={`/user/book?${bookingQuery(trip)}&edit=1`}>Review trip details</Link></div></main>;
  }
  return <TripSearch key={bookingQuery(trip)} trip={trip as ValidTrip} />;
}

export default function Page() {
  return <Suspense fallback={<div className={styles.loading}>Loading your trip…</div>}><SearchPage /></Suspense>;
}
