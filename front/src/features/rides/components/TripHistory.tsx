"use client";

import Link from "next/link";
import { ArrowRight, History, LoaderCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { rideApi } from "../client";
import type { TripHistoryPage } from "../types";
import RideDetails from "./RideDetails";
import { tripDate } from "./TripCompletion";
import styles from "./trip-history.module.css";

export default function TripHistory({ role, revision = 0 }: { role: "partner" | "user"; revision?: number }) {
  const [status, setStatus] = useState("all");
  const [attempt, setAttempt] = useState(0);
  return <section className={styles.history} aria-label="Trip history">
    <div className={styles.toolbar}>
      <div className={styles.filters} aria-label="Filter trip history">{["all", "completed", "cancelled"].map(value => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{value === "all" ? "All trips" : value === "completed" ? "Completed" : "Cancelled"}</button>)}</div>
      <button type="button" className={styles.secondary} onClick={() => setAttempt(value => value + 1)} aria-label="Refresh trip history"><RefreshCw size={15} />Refresh</button>
    </div>
    <HistoryResults key={`${role}:${status}:${attempt}:${revision}`} role={role} status={status} />
  </section>;
}

function HistoryResults({ role, status }: { role: "partner" | "user"; status: string }) {
  const [page, setPage] = useState<TripHistoryPage>({ rides: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const load = useCallback((cursor?: string) => {
    if (busy.current) return;
    busy.current = true;
    const currentController = new AbortController();
    controller.current = currentController;
    const signal = AbortSignal.any([currentController.signal, AbortSignal.timeout(20000)]);
    const query = new URLSearchParams({ status });
    if (cursor) query.set("cursor", cursor);
    return rideApi<TripHistoryPage>(`${role === "partner" ? "/api/partner/rides/history" : "/api/rides/history"}?${query}`, undefined, "GET", signal)
      .then(result => {
        if (!signal.aborted) setPage(previous => ({ ...result, rides: cursor ? [...previous.rides, ...result.rides.filter(ride => !previous.rides.some(item => item.id === ride.id))] : result.rides }));
      })
      .catch((cause: unknown) => {
        if (!currentController.signal.aborted) setError(cause instanceof Error ? cause.message : "Unable to load trip history.");
      })
      .finally(() => { if (!currentController.signal.aborted) { busy.current = false; setLoading(false); } });
  }, [role, status]);
  useEffect(() => {
    void load();
    return () => { controller.current?.abort(); busy.current = false; };
  }, [load]);

  function loadPage(cursor?: string) {
    if (busy.current) return;
    setLoading(true); setError("");
    void load(cursor);
  }

  return <div aria-busy={loading}>
    {page.rides.length > 0 && <div className={styles.historyList}>{page.rides.map(ride => <article key={ride.id} className={styles.historyCard}>
      <div className={styles.receiptHeading}><div><p className={styles.eyebrow}>{ride.vehicleModel || `${ride.vehicleType} trip`}</p><p>{tripDate(ride.completedAt || ride.cancelledAt || ride.createdAt)}</p></div><span className={styles.status} data-status={ride.status}>{ride.status.charAt(0).toUpperCase() + ride.status.slice(1)}</span></div>
      <RideDetails ride={ride} />
      <div className={styles.historyFooter}><span>Trip #{ride.id.slice(-8).toUpperCase()}</span>{role === "user" && <Link href={`/user/trips/${ride.id}`}>View trip<ArrowRight size={14} /></Link>}</div>
    </article>)}</div>}
    {loading && <p role="status" className={styles.loadState}><LoaderCircle size={19} className={styles.spinner} />Loading trips…</p>}
    {error && <div role="alert" className={styles.error}><p>{error}</p><button type="button" className={styles.secondary} onClick={() => loadPage(page.nextCursor || undefined)}>Try again</button></div>}
    {!loading && !error && !page.rides.length && <div className={styles.empty}><History size={34} strokeWidth={1.3} /><h2>{status === "all" ? "No past trips yet" : `No ${status} trips`}</h2><p>{role === "partner" ? "Your completed and cancelled trips will appear here, even when you’re offline." : "Your trip history will appear here after your first journey."}</p><Link className={styles.primary} href={role === "partner" ? "/partner/dashboard" : "/user/book"}>{role === "partner" ? "Partner dashboard" : "Plan a trip"}<ArrowRight size={15} /></Link></div>}
    {!loading && !error && page.nextCursor && <button type="button" className={styles.loadMore} onClick={() => loadPage(page.nextCursor!)}>Load more trips</button>}
  </div>;
}
