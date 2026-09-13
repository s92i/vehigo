"use client";
import { Activity, ArrowRight, Car, CheckCircle2, CircleDollarSign, Clock3, RefreshCw, Users } from "lucide-react";
import { useAdminData } from "./useAdminData";
import { ActivityFeed, date, Empty, LoadState, money, RideTable } from "./Shared";
import { statusLabels, type OperationsOverview } from "./types";
import styles from "./operations.module.css";

export default function Overview({ range, onOpen, onNavigate }: { range: string; onOpen: (id: string) => void; onNavigate: (tab: "rides" | "activity" | "reviews", status?: string, payment?: string, live?: boolean) => void }) {
  const result = useAdminData<OperationsOverview>(`/api/admin/operations?range=${range}`);
  const data = result.data;
  const max = Math.max(1, ...data?.trend.flatMap(point => [point.requested, point.completed]) || []);
  const cards = [
    { label: "Total rides", value: data?.total.toLocaleString(), note: "Requested in this period", icon: Car, tone: "neutral" },
    { label: "Active right now", value: data?.active.toLocaleString(), note: data ? `${data.waiting} waiting · ${data.inProgress} in progress` : "Across the platform", icon: Activity, tone: "blue" },
    { label: "Completed rides", value: data?.completed.toLocaleString(), note: data?.total ? `${Math.round(data.completed / data.total * 100)}% of requests in this period` : "Of requests in this period", icon: CheckCircle2, tone: "green" },
    { label: "Collected online", value: data ? money(data.collectedOnline) : undefined, note: "USD · excludes cash and refunds", icon: CircleDollarSign, tone: "purple" },
  ];
  return <div className={styles.overview}>
    <div className={styles.updateRow}><span><span className={styles.liveDot} />{data ? `Updated ${date(data.generatedAt)}` : "Connecting to your platform"} · Refreshes every 30 seconds</span><button className={styles.secondary} onClick={result.refresh}><RefreshCw size={14} />Refresh</button></div>
    <div className={styles.metrics}>{cards.map(({ label, value, note, icon: Icon, tone }) => <article key={label} className={styles.metric}><div><span>{label}</span><span className={styles.metricIcon} data-tone={tone}><Icon size={18} /></span></div><strong>{value ?? "—"}</strong><p>{note}</p></article>)}</div>
    <LoadState {...result} retry={result.refresh} stale={!!data} />
    {data && <>
      <section className={styles.attention} aria-label="Needs attention"><strong><Clock3 size={15} />Needs attention</strong><button onClick={() => onNavigate("rides", "all", "pending", true)}><b>{data.pendingPayments}</b>pending payments<ArrowRight size={13} /></button><button onClick={() => onNavigate("rides", "all", "refund_pending", true)}><b>{data.pendingRefunds}</b>pending refunds<ArrowRight size={13} /></button><button onClick={() => onNavigate("reviews")}><b>{data.pendingReviews}</b>pending reviews<ArrowRight size={13} /></button></section>
      <div className={styles.chartGrid}><section className={styles.panel} aria-labelledby="ride-activity-title"><div className={styles.panelHeading}><div><h2 id="ride-activity-title">Ride activity</h2><p>Daily requests and completions · last {data.trend.length} days · UTC</p></div><Activity size={18} /></div>
        {data.trend.some(point => point.requested || point.completed) ? <><div className={styles.legend}><span><i />Requested</span><span><i />Completed</span></div><div className={styles.chart} role="img" aria-label={`Daily ride activity over ${data.trend.length} days. A table of daily counts is available below.`}>{data.trend.map(point => <div className={styles.barGroup} key={point.day} title={`${point.day}: ${point.requested} requested, ${point.completed} completed`}><span style={{ height: `${point.requested / max * 100}%` }} /><span style={{ height: `${point.completed / max * 100}%` }} /></div>)}</div><div className={styles.chartLabels}><span>{data.trend[0]?.day}</span><span>{data.trend.at(-1)?.day}</span></div></> : <Empty title="Activity will appear here" text="There were no recorded requests or completions in this chart’s date range." />}
        <details className={styles.chartData}><summary>View daily counts</summary><div className={styles.tableScroll}><table className={styles.table}><thead><tr><th>Date (UTC)</th><th>Requested</th><th>Completed</th></tr></thead><tbody>{data.trend.map(point => <tr key={point.day}><td>{point.day}</td><td>{point.requested}</td><td>{point.completed}</td></tr>)}</tbody></table></div></details>
      </section><section className={styles.panel}><div className={styles.panelHeading}><div><h2>Ride breakdown</h2><p>Current status of requests in this period</p></div></div><div className={styles.breakdownBody}>
        <div className={styles.completionRate}><strong>{data.total ? Math.round(data.completed / data.total * 100) : 0}<small>%</small></strong><span>completion rate</span></div>
        <div className={styles.statusStrip} aria-hidden="true">{data.statuses.filter(item => item.count > 0).map(item => <span key={item.status} data-status={item.status} style={{ flexGrow: item.count }} />)}</div>
        <div className={styles.statusList}>{(["completed", "accepted", "pending", "cancelled", "expired"] as const).map(status => <button key={status} onClick={() => onNavigate("rides", status)}><span><i data-status={status} />{statusLabels[status]}</span><strong>{data.statuses.find(item => item.status === status)?.count || 0}</strong></button>)}</div>
      </div></section></div>
      <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Recent rides</h2><p>The latest bookings across your platform.</p></div><button className={styles.textButton} onClick={() => onNavigate("rides")}>View all rides<ArrowRight size={15} /></button></div><RideTable rides={data.recentRides} onOpen={onOpen} /></section>
      <div className={styles.lowerGrid}><section className={styles.panel}><div className={styles.panelHeading}><div><h2>Recent activity</h2><p>What’s happened across Vehigo.</p></div><button className={styles.textButton} onClick={() => onNavigate("activity")}>View all<ArrowRight size={15} /></button></div><ActivityFeed items={data.activity} onOpen={onOpen} /></section>
      <section className={`${styles.panel} ${styles.platform}`}><span className={styles.platformIcon}><Users size={22} /></span><p className={styles.eyebrow}>YOUR PLATFORM</p><h2>People behind every ride.</h2><p>A current snapshot of your community.</p><dl><div><dt>Registered riders</dt><dd>{data.totalRiders.toLocaleString()}</dd></div><div><dt>Total partners</dt><dd>{data.totalPartners.toLocaleString()}</dd></div><div><dt><span className={styles.liveDot} />Available partners</dt><dd>{data.availablePartners.toLocaleString()}</dd></div></dl><p className={styles.dataNote}>Available partners have an approved vehicle and a current availability session. Active rides and attention counts are live totals, independent of the selected period.</p></section></div>
      <p className={styles.dataNote}>Ride totals use the request date. Online collections use the payment date and include only confirmed payments that have not been refunded. Date ranges start at midnight UTC.</p>
    </>}
  </div>;
}
