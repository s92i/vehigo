"use client";

import { getSocket, type LocationUpdate } from "@/lib/socket";
import { useEffect } from "react";

function GeoUpdater({ userId, socketId }: { userId: string; socketId: string }) {
  useEffect(() => {
    if (!userId || !navigator.geolocation) return;
    const socket = getSocket();
    let disposed = false;
    let latest: LocationUpdate | undefined;
    let saved: LocationUpdate | undefined;
    let inFlight = false;
    let lastAttempt = -Infinity;

    function sendLatest() {
      if (disposed || !socket.connected || socket.id !== socketId || !latest || inFlight) return;
      if (saved?.longitude === latest.longitude && saved?.latitude === latest.latitude) return;
      if (Date.now() - lastAttempt < 5000) return;
      const position = latest;
      inFlight = true;
      lastAttempt = Date.now();
      socket.timeout(5000).emit("location:update", position, (error, response) => {
        if (disposed) return;
        inFlight = false;
        if (error || !response?.ok) {
          console.error("[location] Update failed:", error?.message || (response && !response.ok ? response.message : "No acknowledgement"));
          return; // Keep the newest position for the next retry.
        }
        saved = position;
      });
    }

    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (disposed) return;
        latest = { longitude: coords.longitude, latitude: coords.latitude };
        sendLatest();
      },
      (error) => {
        if (error.code === 1) latest = undefined;
        if (!disposed) console.error("[location] Location unavailable:", error.message);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
    // Coalesce frequent readings and retry failures without buffering offline events.
    const timer = setInterval(sendLatest, 5000);
    return () => {
      disposed = true;
      clearInterval(timer);
      navigator.geolocation.clearWatch(watchId);
    };
  }, [userId, socketId]);

  return null;
}

export default GeoUpdater;
