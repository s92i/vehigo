"use client";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAdminData } from "./useAdminData";
import { ActivityFeed, LoadState, Pagination } from "./Shared";
import type { ActivityPage } from "./types";
import styles from "./operations.module.css";
export default function GlobalActivity({ range, onOpen }: { range: string; onOpen: (id: string) => void }) {
  const [filters, setFilters] = useState({ kind: "all", page: 1 });
  const result = useAdminData<ActivityPage>(`/api/admin/activity?${new URLSearchParams({ range, kind: filters.kind, page: String(filters.page) })}`);
  return <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Global activity</h2><p>Recorded updates across the platform, newest first.</p></div><button className={styles.secondary} onClick={result.refresh}><RefreshCw size={14} />Refresh</button></div>
    <div className={styles.activityFilters} aria-label="Activity categories">{["all", "rides", "payments", "reviews", "accounts"].map(kind => <button key={kind} aria-pressed={filters.kind === kind} onClick={() => setFilters({ kind, page: 1 })}>{kind === "all" ? "All activity" : kind}</button>)}</div>
    <LoadState {...result} retry={result.refresh} stale={!!result.data} />{result.data && <><ActivityFeed items={result.data.items} onOpen={onOpen} /><Pagination {...result.data} onPage={page => setFilters(previous => ({ ...previous, page }))} /></>}
    <p className={styles.dataNote}>Activity uses saved timestamps. Partner and identity review history is recorded from this update onward; older decisions without a recorded date are not reconstructed.</p>
  </section>;
}
