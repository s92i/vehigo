"use client";
import { useState } from "react";
import { Activity, CalendarDays, Car, LayoutDashboard, ShieldCheck } from "lucide-react";
import ReviewCentre from "./ReviewCentre";
import Overview from "../operations/Overview";
import RideExplorer from "../operations/RideExplorer";
import GlobalActivity from "../operations/GlobalActivity";
import RideInspector from "../operations/RideInspector";
import styles from "../operations/operations.module.css";

type Tab = "overview" | "rides" | "activity" | "reviews";
export default function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("overview");
  const [range, setRange] = useState("30");
  const [rideId, setRideId] = useState<string>();
  const [initialFilters, setInitialFilters] = useState({ status: "all", payment: "all" });
  function navigate(next: Tab, status = "all", payment = "all", live = false) {
    setInitialFilters({ status, payment });
    if (live) setRange("all");
    setTab(next);
  }
  const tabs = [{ id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "rides", label: "Ride explorer", icon: Car }, { id: "activity", label: "Global activity", icon: Activity }, { id: "reviews", label: "Review centre", icon: ShieldCheck }] as const;
  return <main className={styles.page}><div className={styles.shell}>
    <header className={styles.header}><div><p className={styles.eyebrow}>ADMIN WORKSPACE</p><h1>Your platform, at a glance.</h1><p>Every ride, every update. A clear view of what’s happening across Vehigo.</p></div>{tab !== "reviews" && <label className={styles.dateSelect}><CalendarDays size={16} /><span className={styles.srOnly}>Date range</span><select value={range} onChange={event => setRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select></label>}</header>
    <div className={styles.tabs} role="tablist" aria-label="Admin workspace">{tabs.map(({ id, label, icon: Icon }) => <button key={id} id={`admin-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls="admin-panel" tabIndex={tab === id ? 0 : -1} onClick={() => navigate(id)} onKeyDown={event => { const index = tabs.findIndex(item => item.id === id); const target = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null; if (target !== null) { event.preventDefault(); navigate(tabs[target].id); document.getElementById(`admin-tab-${tabs[target].id}`)?.focus(); } }}><Icon size={16} />{label}</button>)}</div>
    <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
      {tab === "overview" && <Overview range={range} onOpen={setRideId} onNavigate={navigate} />}
      {tab === "rides" && <RideExplorer key={`${range}:${initialFilters.status}:${initialFilters.payment}`} range={range} initialStatus={initialFilters.status} initialPayment={initialFilters.payment} onOpen={setRideId} />}
      {tab === "activity" && <GlobalActivity key={range} range={range} onOpen={setRideId} />}
      {tab === "reviews" && <ReviewCentre />}
    </div>
    {rideId && <RideInspector key={rideId} id={rideId} onClose={() => setRideId(undefined)} />}
  </div></main>;
}
