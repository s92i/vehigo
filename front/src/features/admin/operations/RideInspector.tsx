"use client";
import { useEffect, useRef } from "react";
import { ArrowDownLeft, ArrowUpRight, X } from "lucide-react";
import { useAdminData } from "./useAdminData";
import { date, LoadState, money } from "./Shared";
import { paymentLabel, adminRideLabel, type AdminRide } from "./types";
import styles from "./operations.module.css";
export default function RideInspector({ id, onClose }: { id: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const result = useAdminData<{ ride: AdminRide }>(`/api/admin/rides/${id}`);
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  const ride = result.data?.ride;
  const timeline = ride ? [
    { title: "Ride requested", at: ride.createdAt }, { title: "Partner accepted", at: ride.acceptedAt },
    { title: "Partner on the way", at: ride.onWayAt }, { title: "Partner arrived", at: ride.arrivedAt }, { title: "Pickup verified · Trip started", at: ride.startedAt },
    { title: "Checkout confirmed", at: ride.checkoutConfirmedAt }, { title: "Online payment received", at: ride.paidAt },
    { title: "Trip completed", at: ride.completedAt }, { title: "Trip cancelled", at: ride.cancelledAt },
    { title: "Request expired", at: ride.status === "expired" ? ride.expiresAt : undefined },
  ].filter((entry): entry is { title: string; at: string } => !!entry.at && Number.isFinite(Date.parse(entry.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : [];
  return <dialog className={styles.inspector} ref={dialog} onCancel={onClose} aria-labelledby="ride-detail-title"><div className={styles.inspectorHeader}><div><p className={styles.eyebrow}>RIDE DETAILS</p><h2 id="ride-detail-title">#{id.slice(-8).toUpperCase()}</h2></div><button autoFocus aria-label="Close ride details" onClick={onClose}><X size={21} /></button></div>
    <div className={styles.inspectorBody}><LoadState {...result} retry={result.refresh} stale={!!ride} />{ride && <><div className={styles.detailStatus}><span className={styles.badge} data-status={ride.status}>{adminRideLabel(ride)}</span><span>{ride.distanceKm.toFixed(1)} km · {ride.vehicleType === "loading" ? "Cargo" : ride.vehicleType}</span></div>
      <div className={styles.detailRoute}><p><ArrowUpRight size={18} /><span><small>PICKUP</small>{ride.pickup}</span></p><p><ArrowDownLeft size={18} /><span><small>DROP-OFF</small>{ride.drop}</span></p></div>
      <dl className={styles.facts}><div><dt>Rider</dt><dd>{ride.riderName}<small>{ride.riderEmail}</small></dd></div><div><dt>Partner</dt><dd>{ride.partnerName || "Not assigned"}<small>{ride.partnerEmail}</small></dd></div><div><dt>Vehicle</dt><dd>{ride.vehicleModel || "Not assigned"}<small>{ride.vehicleNumber}</small></dd></div><div><dt>Estimated fare</dt><dd>{money(ride.estimatedFare)}<small>USD · excludes extras</small></dd></div><div><dt>Payment</dt><dd>{paymentLabel(ride)}{ride.paymentAmount !== undefined && <small>{money(ride.paymentAmount)} USD</small>}</dd></div><div><dt>Waiting rate</dt><dd>{ride.waitingCharge === undefined ? "Not recorded" : `${money(ride.waitingCharge)}/min`}</dd></div></dl>
      {ride.paymentMethod === "cash" && <p className={styles.dataNote}>Cash was selected at checkout. The app does not record whether the partner collected it.</p>}
      {ride.paymentStatus === "refund_pending" && <p className={styles.warning}>Payment cancellation or refund is pending. Review the payment provider if this does not resolve.</p>}
      <h3 className={styles.timelineHeading}>Trip timeline</h3><ol className={styles.timeline}>{timeline.map(entry => <li key={entry.title}><span /><div><strong>{entry.title}</strong><time dateTime={entry.at}>{date(entry.at)}</time></div></li>)}</ol><p className={styles.reference}>Full reference: {ride.id}</p>
    </>}</div></dialog>;
}
