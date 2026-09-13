"use client";
import Link from "next/link";
import { Activity, ArrowDownLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, Clock3, CreditCard, LoaderCircle, Users } from "lucide-react";
import { paymentLabel, statusLabels, type ActivityItem, type AdminRide } from "./types";
import styles from "./operations.module.css";

export const money = (amount?: number) => typeof amount === "number" && Number.isFinite(amount) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount) : "—";
export const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Not recorded";
export function LoadState({ loading, error, retry, stale = false }: { loading?: boolean; error?: string; retry: () => void; stale?: boolean }) {
  if (loading) return <div className={styles.loading} role="status"><LoaderCircle size={20} className={styles.spinner} />Loading platform activity…</div>;
  if (error) return <div className={styles.error} role="alert"><span>{stale && "Showing the last successful update. "}{error}</span><button onClick={retry}>Try again</button></div>;
  return null;
}
export function Empty({ title, text }: { title: string; text: string }) { return <div className={styles.empty}><Activity size={24} /><h3>{title}</h3><p>{text}</p></div>; }
export function RideTable({ rides, onOpen }: { rides: AdminRide[]; onOpen: (id: string) => void }) {
  if (!rides.length) return <Empty title="No rides to show" text="Try another date range or adjust your filters. New bookings will appear here." />;
  return <div className={styles.tableScroll}><table className={styles.table}><caption className={styles.srOnly}>Rides across all riders and partners</caption><thead><tr><th>Ride / rider</th><th>Journey</th><th>Partner / vehicle</th><th>Status</th><th>Fare / payment</th><th><span className={styles.srOnly}>Details</span></th></tr></thead><tbody>{rides.map(ride => <tr key={ride.id}>
    <td><button className={styles.rideLink} onClick={() => onOpen(ride.id)}>#{ride.id.slice(-8).toUpperCase()}</button><strong>{ride.riderName}</strong><small>{date(ride.createdAt)}</small></td>
    <td className={styles.routeCell}><p title={ride.pickup}><ArrowUpRight size={13} />{ride.pickup}</p><p title={ride.drop}><ArrowDownLeft size={13} />{ride.drop}</p></td>
    <td><strong>{ride.partnerName || "Awaiting partner"}</strong><small>{ride.vehicleModel || (ride.vehicleType === "loading" ? "Cargo" : ride.vehicleType)}{ride.vehicleNumber && ` · ${ride.vehicleNumber}`}</small></td>
    <td><span className={styles.badge} data-status={ride.status}>{statusLabels[ride.status]}</span></td>
    <td><strong>{money(ride.estimatedFare)}</strong><small className={styles.paymentLabel} data-status={ride.paymentStatus}>{paymentLabel(ride)}</small></td>
    <td><button className={styles.rowAction} aria-label={`View ride ${ride.id.slice(-8).toUpperCase()}`} onClick={() => onOpen(ride.id)}><ArrowUpRight size={17} /></button></td>
  </tr>)}</tbody></table></div>;
}
export function ActivityFeed({ items, onOpen }: { items: ActivityItem[]; onOpen: (id: string) => void }) {
  if (!items.length) return <Empty title="No activity in this period" text="Recorded ride milestones, payments, accounts, and reviews will appear here." />;
  const icons = { rides: Activity, payments: CreditCard, reviews: Check, accounts: Users };
  return <ol className={styles.feed}>{items.map(item => { const Icon = icons[item.kind]; return <li key={item.id}>
    <span className={styles.eventIcon} data-kind={item.kind}><Icon size={16} /></span><div><div className={styles.eventTop}><strong>{item.title}</strong><time dateTime={item.at}>{date(item.at)}</time></div>
    {item.rideId ? <button className={styles.eventSubject} onClick={() => onOpen(item.rideId!)}>{item.subject}</button> : item.href ? <Link className={styles.eventSubject} href={item.href}>{item.subject}</Link> : <p className={styles.eventSubject}>{item.subject}</p>}
    {item.actor && <small>{item.actor}</small>}{item.reason && <p className={styles.reason}>{item.reason}</p>}</div>
  </li>; })}</ol>;
}
export function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  return <div className={styles.pagination}><span>{total.toLocaleString()} results · Page {page} of {pages}</span><div><button aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} />Previous</button><button aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight size={16} /></button></div></div>;
}
export function RefreshNote() { return <span className={styles.refreshNote}><Clock3 size={12} />Updates every 30 seconds</span>; }
