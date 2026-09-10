"use client";

import { useCallback, useRef, useState } from "react";
import type { RideView } from "../types";
import RiderRequest from "./RiderRequest";
import TripHistory from "./TripHistory";

export default function RiderTrips() {
  const [revision, setRevision] = useState(0);
  const previous = useRef<string | undefined>(undefined);
  const update = useCallback((ride: RideView) => {
    const next = `${ride.id}:${ride.status}`;
    if (previous.current && previous.current !== next && ride.status !== "accepted" && ride.status !== "pending") setRevision(value => value + 1);
    previous.current = next;
  }, []);
  return <><RiderRequest historyOnly activeOnly onRideChange={update} /><TripHistory role="user" revision={revision} /></>;
}
