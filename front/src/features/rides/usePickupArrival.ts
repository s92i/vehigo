"use client";

import { useEffect, useState } from "react";
import { ARRIVAL_REFRESH_MS, type ArrivalResponse } from "./arrival";
import { rideApi } from "./client";

export function usePickupArrival(id: string, enabled: boolean, now: number) {
  const [result, setResult] = useState<{ id: string; data: ArrivalResponse; receivedAt: number }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function update() {
      const startedAt = Date.now();
      try {
        const data = await rideApi<ArrivalResponse>(`/api/rides/${id}/arrival`, undefined, "GET", AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
        if (!disposed) setResult({ id, data: data.status === "ready" ? { ...data, validForMs: Math.max(0, data.validForMs - (Date.now() - startedAt)) } : data, receivedAt: Date.now() });
      } catch {
        if (!disposed) setResult({ id, data: { status: "unavailable", reason: "unavailable" }, receivedAt: Date.now() });
      } finally { if (!disposed) timer = setTimeout(update, ARRIVAL_REFRESH_MS); }
    }
    void update();
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [id, enabled, attempt]);
  const current = enabled && result?.id === id ? result : undefined;
  const ready = current?.data.status === "ready" && Math.max(0, now - current.receivedAt) < current.data.validForMs ? current : undefined;
  return {
    route: ready?.data.status === "ready" ? ready.data.route : undefined,
    arrivalTime: ready?.data.status === "ready" ? new Date(ready.receivedAt + ready.data.route.durationMinutes * 60000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : undefined,
    loading: !current || (current.data.status === "unavailable" && current.data.reason === "updating"),
    retry: () => setAttempt(value => value + 1),
  };
}
