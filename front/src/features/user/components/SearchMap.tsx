"use client";

import L from "leaflet";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import type { Coordinates, DrivingRoute } from "../trip";
import styles from "./search.module.css";

type Props = {
  pickup: string;
  drop: string;
  pickupPosition: Coordinates;
  dropPosition: Coordinates;
  route?: DrivingRoute;
};

function createLocationIcon(label: "PICKUP" | "DROP") {
  return L.divIcon({
    className: styles.marker,
    html: `<span class="${styles.markerLabel}">${label}</span><span class="${styles.markerStem}"></span><span class="${styles.markerDot}"></span>`,
    iconSize: [90, 52],
    iconAnchor: [45, 46],
    popupAnchor: [0, -48],
  });
}

function MapControls({ points }: { points: Coordinates[] }) {
  const map = useMap();
  const fitRoute = useCallback(() => {
    map.invalidateSize();
    const narrow = map.getSize().x < 600;
    map.fitBounds(points, {
      paddingTopLeft: [narrow ? 55 : 110, 95],
      paddingBottomRight: [narrow ? 55 : 110, 85],
      maxZoom: 15,
      animate: false,
    });
  }, [map, points]);

  useEffect(() => {
    fitRoute();
    const observer = new ResizeObserver(fitRoute);
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, fitRoute]);

  return <div className={styles.mapControls}>
    <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => map.zoomIn()}><Plus size={18} /></button>
    <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => map.zoomOut()}><Minus size={18} /></button>
    <button type="button" aria-label="Show entire route" title="Show entire route" onClick={fitRoute}><LocateFixed size={18} /></button>
  </div>;
}

export default function SearchMap({ pickup, drop, pickupPosition, dropPosition, route }: Props) {
  const pickupIcon = useMemo(() => createLocationIcon("PICKUP"), []);
  const dropIcon = useMemo(() => createLocationIcon("DROP"), []);
  const points = useMemo(() => [pickupPosition, ...(route?.coordinates ?? []), dropPosition], [route, pickupPosition, dropPosition]);
  const [tileError, setTileError] = useState(false);
  const [tileVersion, setTileVersion] = useState(0);

  return <div className={styles.map} aria-label={`Route map from ${pickup} to ${drop}`}>
    <MapContainer center={pickupPosition} zoom={10} className={styles.leaflet} scrollWheelZoom={false} zoomControl={false}>
      <TileLayer key={tileVersion} className={styles.tiles}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        eventHandlers={{ tileerror: () => setTileError(true) }} />
      {route && <>
        <Polyline positions={route.coordinates} interactive={false} pathOptions={{ color: "#fff", weight: 8, opacity: 0.95 }} />
        <Polyline positions={route.coordinates} interactive={false} pathOptions={{ color: "#18181b", weight: 4, opacity: 1 }} />
      </>}
      <Marker position={pickupPosition} icon={pickupIcon} title="Pickup location" alt="Pickup location">
        <Popup><strong>Pickup</strong><br />{pickup}</Popup>
      </Marker>
      <Marker position={dropPosition} icon={dropIcon} title="Drop-off location" alt="Drop-off location">
        <Popup><strong>Drop-off</strong><br />{drop}</Popup>
      </Marker>
      <MapControls points={points} />
    </MapContainer>
    {tileError && <div className={styles.tileError} role="status">Some map details couldn’t load. <button type="button" onClick={() => { setTileError(false); setTileVersion(v => v + 1); }}>Retry map</button></div>}
  </div>;
}
