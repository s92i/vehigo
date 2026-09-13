"use client";

import { Bell, LocateFixed, MapPin, Radio, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import LocationField from "@/features/user/components/LocationField";
import type { LocationValue } from "@/features/user/booking";
import { NEARBY_RADIUS_KM } from "@/features/user/nearby-vehicles";
import { rideApi } from "../client";
import type { PartnerFeed, RideView } from "../types";
import RideDetails from "./RideDetails";
import RideChat from "./RideChat";
import PartnerJourney from "./PartnerJourney";
import styles from "./rides.module.css";

function locate(): Promise<LocationValue> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Location isn’t supported here. Select your current area instead."));
    navigator.geolocation.getCurrentPosition(({ coords }) => resolve({
      text: `GPS · ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
      position: [coords.latitude, coords.longitude],
    }), error => reject(new Error(error.code === 1
      ? "Location permission is blocked. Allow location in your browser, or select your current area."
      : "Couldn’t get your location. Try again outdoors, or select your current area.")),
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
  });
}

export default function PartnerOperations() {
  const [feed, setFeed] = useState<PartnerFeed | null>(null);
  const [mode, setMode] = useState<"live" | "manual">("live");
  const [location, setLocation] = useState<LocationValue>({ text: "", position: null });
  const [error, setError] = useState("");
  const [feedError, setFeedError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const initialized = useRef(false);
  const seen = useRef(new Set<string>());
  const mounted = useRef(true);
  const version = useRef(0);
  const mutating = useRef(false);

  const refresh = useCallback(async () => {
    const requestVersion = ++version.current;
    const next = await rideApi<PartnerFeed>("/api/partner/rides");
    if (!mounted.current || requestVersion !== version.current) return;
    const fresh = next.rides.filter(ride => !seen.current.has(ride.id));
    next.rides.forEach(ride => seen.current.add(ride.id));
    if (fresh.length) {
      setNotice(`${fresh.length} new nearby trip ${fresh.length === 1 ? "request" : "requests"}. Review the pickup below.`);
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState === "hidden") {
        try {
          new Notification("Vehigo · New trip request", { body: "A rider is waiting in your area. Open your partner dashboard to review.", tag: "vehigo-trip-request" });
        } catch { /* Some mobile browsers require push; the inbox still updates. */ }
      }
    }
    setFeed(next);
    if (!initialized.current) {
      initialized.current = true;
      setMode(next.availability.mode);
      setLocation({ text: next.availability.label, position: next.availability.position });
    }
    setFeedError("");
    return next;
  }, []);

  useEffect(() => {
    mounted.current = true;
    const requestVersion = version;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastHeartbeat = 0;
    async function poll() {
      if (mutating.current) { timer = setTimeout(poll, 5000); return; }
      try {
        const next = await refresh();
        if (!stopped && next?.availability.enabled && Date.now() - lastHeartbeat >= 15000) {
          await rideApi("/api/partner/availability", { action: "heartbeat" });
          lastHeartbeat = Date.now();
        }
      } catch (cause) { if (!stopped) setFeedError(cause instanceof Error ? cause.message : "Unable to load requests."); }
      finally { if (!stopped) timer = setTimeout(poll, 5000); }
    }
    void poll();
    return () => { stopped = true; mounted.current = false; ++requestVersion.current; clearTimeout(timer); };
  }, [refresh]);

  const gpsEnabled = feed?.availability.enabled && feed.availability.mode === "live";
  useEffect(() => {
    if (!gpsEnabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function updateGps() {
      try {
        const current = await locate();
        if (stopped) return;
        await rideApi("/api/partner/availability", { action: "location", mode: "live", position: current.position, label: current.text });
        if (!stopped) setLocationError("");
      } catch (cause) { if (!stopped) setLocationError(cause instanceof Error ? cause.message : "Location unavailable."); }
      finally { if (!stopped) timer = setTimeout(updateGps, 30000); }
    }
    void updateGps();
    return () => { stopped = true; clearTimeout(timer); };
  }, [gpsEnabled]);

  async function perform(operation: () => Promise<unknown>) {
    if (mutating.current) return;
    mutating.current = true; setBusy(true); setError(""); ++version.current;
    try { await operation(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Please try again."); }
    finally { mutating.current = false; setBusy(false); }
  }
  async function goOnline() {
    const current = mode === "live" ? await locate() : location;
    if (!current.position) throw new Error("Select your current area from the address suggestions.");
    await rideApi("/api/partner/availability", { action: "online", mode, label: current.text, position: current.position });
    setLocationError("");
  }
  async function changeJourney(action: string, pin?: string) {
    const id = feed?.active?.id;
    if (!id) return;
    await perform(async () => {
      const result = await rideApi<{ ride: RideView }>(`/api/rides/${id}`, { action, ...(pin ? { pin } : {}) });
      // Apply the persisted action response immediately, even if refreshing the
      // rest of the dashboard fails. Never infer success from a button click.
      setFeed(previous => previous?.active?.id === id ? { ...previous, active: result.ride.status === "accepted" ? result.ride : null } : previous);
      setNotice(action === "complete" ? "Trip completed. It is now saved in your trip history." : "Trip updated.");
    });
  }
  const availability = feed?.availability;
  const position = availability?.position;
  return <section id="partner-operations" className={styles.panel} aria-labelledby="operations-title">
    <div className={styles.heading}>
      <div><p className={styles.eyebrow}>YOUR WORKSPACE</p><h2 id="operations-title">Location & trip requests</h2><Link className={styles.historyLink} href="/partner/trips">View trip history →</Link></div>
      <span className={styles.badge} data-online={!!availability?.online && !feedError}><Radio size={14} />{feedError ? "Connection interrupted" : !feed ? "Connecting…" : feed.active ? "On a trip" : availability?.online ? "Online · Receiving requests" : "Offline"}</span>
    </div>
    <p className={styles.muted}>Match with riders within {NEARBY_RADIUS_KM} km of your current location. Keep this dashboard open while you’re available.</p>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {feedError && <p role="alert" className={styles.error}>{feedError}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    <div className={styles.columns}>
      <div className={styles.settings}>
        <h3><MapPin size={17} style={{ display: "inline", marginRight: 7 }} />Your location</h3>
        <label className={styles.choice}>Location source<select value={mode} onChange={event => setMode(event.target.value as "live" | "manual")} disabled={busy}>
          <option value="live">Live device location (GPS)</option><option value="manual">Select my current area</option>
        </select></label>
        {mode === "manual" ? <><LocationField label="Current area" value={location} onChange={setLocation} /><p className={styles.muted}>Choose where you are now. Update this area whenever you move; it stays fixed until you change it.</p></>
          : <p className={styles.muted}>Allow location access to keep your position up to date automatically.</p>}
        {locationError && <p role="alert" className={styles.error}>{locationError}</p>}
        <div className={styles.actions}>
          <button className={styles.button} disabled={busy || !feed} onClick={() => void perform(goOnline)}><LocateFixed size={16} />{busy ? "Updating…" : availability?.online ? "Update location" : "Go online"}</button>
          {availability?.enabled && <button className={styles.secondary} disabled={busy} onClick={() => void perform(async () => { await rideApi("/api/partner/availability", { action: "offline" }); setNotice("You’re offline. New trip requests are paused."); })}>Go offline</button>}
        </div>
        {position && <div className={styles.location}><p className={styles.eyebrow}>SAVED LOCATION · {availability?.mode === "manual" ? "SELECTED AREA" : "GPS"}</p><strong>{availability?.label || "Current location"}</strong><p className={styles.muted}>{position[0].toFixed(5)}, {position[1].toFixed(5)}<br />{availability?.updatedAt && `Updated ${new Date(availability.updatedAt).toLocaleString()}`}</p><a href={`https://www.openstreetmap.org/?mlat=${position[0]}&mlon=${position[1]}#map=13/${position[0]}/${position[1]}`} target="_blank" rel="noreferrer">View location on map</a></div>}
        <p className={styles.muted}>{availability?.reason}</p>
      </div>
      <div>
        <div className={styles.heading}><h3>{feed?.active ? "Your current trip" : `Trip requests${feed ? ` (${feed.rides.length})` : ""}`}</h3><button className={styles.secondary} disabled={busy} onClick={() => void perform(refresh)} aria-label="Refresh trip requests"><RefreshCw size={14} /></button></div>
        {feed?.active ? <><RideDetails ride={feed.active} /><PartnerJourney key={feed.active.id} ride={feed.active} busy={busy} actionError={error} onAction={changeJourney} /></>
          : feed?.rides.length ? feed.rides.map(ride => <div key={ride.id}><RideDetails ride={ride} /><p className={styles.muted}>Available until {new Date(ride.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p><button className={styles.button} disabled={busy || !!feedError} onClick={() => void perform(async () => { await rideApi(`/api/rides/${ride.id}`, { action: "accept" }); setNotice("Trip accepted. Contact the rider to arrange pickup."); })}>Accept trip</button></div>)
          : <div className={styles.empty}><Bell size={28} strokeWidth={1.4} /><h3>{!feed ? "Loading requests…" : availability?.online ? "Waiting for nearby riders" : "Go online to receive trips"}</h3><p className={styles.muted}>{availability?.online ? `New ${availability.vehicleType} requests appear here automatically when their pickup is within ${NEARBY_RADIUS_KM} km. Matching vehicle types must also be in the same area.` : "Set your location and availability. An approved listing alone doesn’t make you available for a trip."}</p></div>}
        {feed?.active && <RideChat ride={feed.active} role="partner" />}
        <div className={styles.actions}><button className={styles.secondary} onClick={async () => {
          if (typeof Notification === "undefined") { setNotice("Browser alerts aren’t supported here. New requests still appear in this inbox."); return; }
          const permission = await Notification.requestPermission();
          setNotice(permission === "granted" ? "Browser alerts enabled while this dashboard is open." : "Browser alerts are off. New requests still appear in this inbox.");
        }}><Bell size={15} />Enable browser alerts</button></div>
        <p className={styles.muted}>Requests refresh every 5 seconds. Availability pauses shortly after this dashboard closes or loses connection.</p>
      </div>
    </div>
  </section>;
}
