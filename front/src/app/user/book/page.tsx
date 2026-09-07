"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowDownUp, Check, Circle, LocateFixed, LoaderCircle, MapPin, Phone, ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { bookingQuery, isContactValid, normalizeContact, parsePlaces, readBooking, validateBooking, VEHICLE_OPTIONS, type BookingDraft, type BookingErrors, type LocationValue } from "@/features/user/booking";
import FlowSteps from "@/features/user/components/FlowSteps";
import LocationField from "@/features/user/components/LocationField";
import VehicleIcon from "@/features/user/components/VehicleIcon";
import styles from "@/features/user/components/booking.module.css";

function BookingForm({ query }: { query: string }) {
  const router = useRouter();
  const initial = readBooking(new URLSearchParams(query));
  const [draft, setDraft] = useState<BookingDraft>(initial);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef<AbortController | null>(null);
  const errors: BookingErrors = submitted ? validateBooking(draft) : {};
  const selected = VEHICLE_OPTIONS.find(item => item.id === draft.vehicle);
  const editing = new URLSearchParams(query).get("edit") === "1";
  const canCancel = editing && Object.keys(validateBooking(initial)).length === 0;
  const returnHref = `/user/search?${bookingQuery(initial)}`;

  useEffect(() => () => { locationRequest.current?.abort(); locationRequest.current = null; }, []);

  function changePickup(pickup: LocationValue) {
    locationRequest.current?.abort();
    locationRequest.current = null;
    setLocating(false); setLocationError("");
    setDraft(previous => ({ ...previous, pickup }));
  }

  function locate() {
    setLocationError("");
    if (!navigator.geolocation) { setLocationError("Your browser doesn’t support location access. Search for your pickup address instead."); return; }
    locationRequest.current?.abort();
    const controller = new AbortController();
    locationRequest.current = controller;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (controller.signal.aborted) return;
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`https://photon.komoot.io/reverse?lon=${coords.longitude}&lat=${coords.latitude}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Address unavailable");
        const place = parsePlaces(await response.json())[0];
        if (!place) throw new Error("Address unavailable");
        if (!controller.signal.aborted) setDraft(previous => ({ ...previous, pickup: { text: place.text, position: [coords.latitude, coords.longitude] } }));
      } catch {
        if (locationRequest.current === controller) setLocationError("We couldn’t find your address. Please search for your pickup location.");
      } finally {
        clearTimeout(timeout);
        if (locationRequest.current === controller) setLocating(false);
      }
    }, error => {
      if (controller.signal.aborted) return;
      setLocating(false);
      setLocationError(error.code === 1 ? "Location access was denied. Search for your pickup address instead." : "Your location couldn’t be determined. Try again or search for an address.");
    }, { timeout: 10000, maximumAge: 60000, enableHighAccuracy: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    if (Object.keys(validateBooking(draft)).length) {
      requestAnimationFrame(() => document.getElementById("trip-form")?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setPending(true);
    const nextQuery = bookingQuery(draft);
    // Keep the completed form in this history entry so browser Back restores it.
    window.history.replaceState(null, "", `/user/book?${nextQuery}`);
    router.push(`/user/search?${nextQuery}`);
  }

  return <main className={styles.page}><div className={styles.shell}>
    <header className={styles.header}><Link href="/" className={styles.brand}>VEHIGO</Link><FlowSteps step={1} /></header>
    <div className={styles.intro}>
      <Link href={canCancel ? returnHref : "/"} className={styles.back} aria-label={canCancel ? "Back to ride options" : "Back to home"}><ArrowLeft size={17} /></Link>
      <div><h1>{editing ? "Edit your trip" : "Where are you headed?"}</h1><p>Choose your vehicle and add your route. We’ll find the options that fit.</p></div>
    </div>
    <div className={styles.layout}>
      <form id="trip-form" className={styles.form} noValidate onSubmit={submit}>
        <fieldset id="vehicle" className={styles.section} aria-invalid={!!errors.vehicle} aria-describedby={errors.vehicle ? "vehicle-error" : undefined} tabIndex={-1}>
          <legend>Your vehicle</legend><p className={styles.subtext}>One choice for the whole journey.</p>
          <div className={styles.vehicles}>{VEHICLE_OPTIONS.map(option => <label key={option.id} className={styles.vehicle}>
            <input type="radio" name="vehicle" value={option.id} checked={draft.vehicle === option.id} onChange={() => setDraft(previous => ({ ...previous, vehicle: option.id }))} />
            <span><VehicleIcon type={option.id} />{option.label}</span>
          </label>)}</div>
          <div className={styles.vehicleNote}>{selected ? <><Check size={13} />{selected.description}</> : "Choose the type of vehicle you need."}</div>
          {errors.vehicle && <p id="vehicle-error" className={styles.fieldError}>{errors.vehicle}</p>}
        </fieldset>
        <section className={styles.section} aria-labelledby="route-heading">
          <div className={styles.routeTop}><h2 id="route-heading">Your route</h2><div className={styles.routeTools}>
            <button className={styles.textButton} type="button" onClick={locate} disabled={locating}>{locating ? <LoaderCircle size={13} className={styles.spinner} /> : <LocateFixed size={13} />}{locating ? "Locating…" : "Use my location"}</button>
            <button className={styles.textButton} type="button" aria-label="Swap pickup and drop-off" disabled={!draft.pickup.text && !draft.drop.text} onClick={() => {
              locationRequest.current?.abort(); locationRequest.current = null; setLocating(false); setLocationError("");
              setDraft(previous => ({ ...previous, pickup: previous.drop, drop: previous.pickup }));
            }}><ArrowDownUp size={14} />Swap</button>
          </div></div>
          <LocationField label="Pickup" value={draft.pickup} onChange={changePickup} error={errors.pickup} />
          {locationError && <p className={styles.fieldError} role="alert">{locationError}</p>}
          <LocationField label="Drop-off" value={draft.drop} onChange={drop => setDraft(previous => ({ ...previous, drop }))} error={errors.drop} />
        </section>
        <section className={styles.section} aria-labelledby="contact-heading"><h2 id="contact-heading">Contact number</h2><p className={styles.subtext}>The number to use for this trip.</p>
          <label className={styles.contactLabel} htmlFor="mobile">Mobile number</label>
          <div className={styles.inputWrap} data-invalid={!!errors.mobile}><Phone size={16} /><input id="mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="Local number or +country code" value={draft.mobile} onChange={event => setDraft(previous => ({ ...previous, mobile: normalizeContact(event.target.value) }))} aria-invalid={!!errors.mobile} aria-describedby={errors.mobile ? "mobile-error" : "mobile-hint"} />{isContactValid(draft.mobile) && <Check size={16} className={styles.locationCheck} />}</div>
          {errors.mobile ? <p id="mobile-error" className={styles.fieldError}>{errors.mobile}</p> : <span id="mobile-hint" className={styles.fieldHint}>For international numbers, include + and the country code.</span>}
        </section>
      </form>
      <aside className={styles.aside} aria-label="Trip preview"><h2>Your trip, ready to go</h2>
        <div className={styles.selectedVehicle}><VehicleIcon type={draft.vehicle} /><div><strong>{selected?.label ?? "Choose a vehicle"}</strong><p>{selected?.description ?? "Your selection will appear here"}</p></div></div>
        <div className={styles.tripStops}>
          <div><Circle size={13} /><div><small>Pickup</small><p>{draft.pickup.position ? draft.pickup.text : "Select your starting point"}</p></div></div>
          <div><MapPin size={14} /><div><small>Drop-off</small><p>{draft.drop.position ? draft.drop.text : "Select your destination"}</p></div></div>
        </div>
        <div className={styles.contactSummary}><span><Phone size={13} />Contact</span><strong>{isContactValid(draft.mobile) ? `•••• ${draft.mobile.slice(-4)}` : "Add a number"}</strong></div>
        <button type="submit" form="trip-form" disabled={pending} className={styles.primary}>{pending ? <><LoaderCircle size={16} className={styles.spinner} />Opening ride options…</> : <>{editing ? "Update ride options" : "See ride options"}<ArrowRight size={16} /></>}</button>
        <p className={styles.note}>Review your route and estimated fares next. Searching doesn’t reserve a vehicle.</p>
        {canCancel && <Link href={returnHref} className={styles.cancel}>Cancel changes</Link>}
      </aside>
    </div>
    <p className={styles.footer}><ShieldCheck size={14} />Your route. Your vehicle. Clear choices.</p>
  </div></main>;
}

function BookingPage() {
  const params = useSearchParams();
  return <BookingForm key={params.toString()} query={params.toString()} />;
}

export default function Page() {
  return <Suspense fallback={<div className={styles.page}>Loading trip details…</div>}><BookingPage /></Suspense>;
}
