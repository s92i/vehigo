"use client";
import { useState } from "react";
import { Search, RefreshCw, X } from "lucide-react";
import { useAdminData } from "./useAdminData";
import { LoadState, Pagination, RefreshNote, RideTable } from "./Shared";
import type { RidePage } from "./types";
import styles from "./operations.module.css";

export default function RideExplorer({ range, initialStatus = "all", initialPayment = "all", onOpen }: { range: string; initialStatus?: string; initialPayment?: string; onOpen: (id: string) => void }) {
  const [filters, setFilters] = useState({ status: initialStatus, vehicle: "all", payment: initialPayment, q: "", page: 1 });
  const [search, setSearch] = useState("");
  const query = new URLSearchParams({ range, ...filters, page: String(filters.page) });
  const result = useAdminData<RidePage>(`/api/admin/rides?${query}`);
  const update = (field: "status" | "vehicle" | "payment", value: string) => setFilters(previous => ({ ...previous, [field]: value, page: 1 }));
  return <section className={styles.panel} aria-label="Ride explorer"><div className={styles.panelHeading}><div><h2>All rides</h2><p>Every request, from first pickup to final payment.</p></div><button className={styles.secondary} onClick={result.refresh}><RefreshCw size={14} />Refresh</button></div>
    <div className={styles.filters}><form className={styles.search} onSubmit={event => { event.preventDefault(); setFilters(previous => ({ ...previous, q: search.trim(), page: 1 })); }}><Search size={16} /><input aria-label="Search rides" placeholder="Rider, partner, location or ride ID" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} /><button type="submit">Search</button></form>
    <label>Status<select value={filters.status} onChange={event => update("status", event.target.value)}><option value="all">All statuses</option><option value="active">Active rides</option><option value="pending">Waiting for partner</option><option value="accepted">Assigned trips</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select></label>
    <label>Vehicle<select value={filters.vehicle} onChange={event => update("vehicle", event.target.value)}><option value="all">All vehicles</option><option value="car">Car</option><option value="bike">Bike</option><option value="auto">Auto</option><option value="loading">Cargo</option><option value="truck">Truck</option></select></label>
    <label>Payment<select value={filters.payment} onChange={event => update("payment", event.target.value)}><option value="all">All payments</option><option value="cash">Cash selected</option><option value="paid">Paid online</option><option value="pending">Payment pending</option><option value="refund_pending">Refund pending</option><option value="refunded">Refunded</option><option value="unselected">Not selected</option></select></label></div>
    {(filters.q || filters.status !== "all" || filters.vehicle !== "all" || filters.payment !== "all") && <div className={styles.filterSummary}><span>{filters.q ? `Search: “${filters.q}”` : "Filters applied"}</span><button onClick={() => { setSearch(""); setFilters({ status: "all", vehicle: "all", payment: "all", q: "", page: 1 }); }}><X size={12} />Clear filters</button></div>}
    <LoadState {...result} retry={result.refresh} stale={!!result.data} />{result.data && <><RideTable rides={result.data.rides} onOpen={onOpen} /><Pagination {...result.data} onPage={page => setFilters(previous => ({ ...previous, page }))} /></>}
    <div className={styles.panelFooter}><span>Fares are estimates in USD. Cash selection does not confirm collection.</span><RefreshNote /></div>
  </section>;
}
