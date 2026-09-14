"use client";

import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, Popup, Polyline, TileLayer, useMap } from "react-leaflet";
import type { DrivingRoute } from "@/features/user/trip";
import type { RideView } from "../types";
import styles from "./journey.module.css";

function Fit({ points, version }: { points: [number, number][]; version: number }) {
  const map = useMap();
  const [initial] = useState(points);
  useEffect(() => { map.invalidateSize(); map.fitBounds(initial, { padding: [35, 35], maxZoom: 16, animate: false }); }, [map, initial]);
  useEffect(() => {
    if (version) map.fitBounds(points, { padding: [35, 35], maxZoom: 16, animate: false });
    // Recenter only when requested, so location updates do not interrupt map exploration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, version]);
  return null;
}

export default function LiveTripMap({ ride, stale, approximate, route }: { ride: RideView; stale: boolean; approximate: boolean; route?: DrivingRoute }) {
  const [version, setVersion] = useState(0);
  const [tileVersion, setTileVersion] = useState(0);
  const [tileError, setTileError] = useState(false);
  const driver = ride.driverLocation?.position;
  const pickup = ride.pickup.position;
  const drop = ride.drop.position;
  if (!driver || !pickup || !drop) return null;
  const target = ride.journeyStage === "in_progress" ? drop : pickup;
  return <>
    <div className={styles.map} aria-label="Live trip map">
      <MapContainer center={driver} zoom={14} className={styles.mapCanvas} scrollWheelZoom={false}>
        <TileLayer key={tileVersion} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" eventHandlers={{ tileerror: () => setTileError(true) }} />
        {route && !stale && !approximate && <Polyline positions={route.coordinates} interactive={false} pathOptions={{ color: "#2563eb", weight: 5, opacity: 0.75 }} />}
        <CircleMarker center={pickup} radius={8} pathOptions={{ color: "#193b30", fillColor: "#e6f7d3", fillOpacity: 1 }}><Popup>Pickup: {ride.pickup.text}</Popup></CircleMarker>
        <CircleMarker center={drop} radius={8} pathOptions={{ color: "#a65329", fillColor: "#fff0da", fillOpacity: 1 }}><Popup>Drop-off: {ride.drop.text}</Popup></CircleMarker>
        <CircleMarker center={driver} radius={11} pathOptions={{ color: "#fff", weight: 3, fillColor: stale || approximate ? "#748078" : "#2563eb", fillOpacity: 1 }}><Popup>{stale ? "Last known driver location" : approximate ? "Approximate driver location" : "Driver location"}<br />{ride.partnerName}</Popup></CircleMarker>
        <Fit key={`${ride.journeyStage ?? "accepted"}-${!!route}`} points={[driver, ...(route?.coordinates ?? []), target]} version={version} />
      </MapContainer>
    </div>
    <div className={styles.mapActions}><span>{stale || approximate ? "Grey" : "Blue"}: driver · Green: pickup · Orange: drop-off</span><button type="button" onClick={() => setVersion(value => value + 1)}>Recenter map</button></div>
    {tileError && <p className={styles.error} role="status">Map tiles couldn’t load. Location updates continue. <button className={styles.link} onClick={() => { setTileError(false); setTileVersion(value => value + 1); }}>Retry map</button></p>}
  </>;
}
