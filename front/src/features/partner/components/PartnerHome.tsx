"use client";

import axios from "axios";
import { ArrowDownLeft, ArrowUpRight, BadgeCheck, Banknote, Check, ChevronRight, FileCheck2, LoaderCircle, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { UserProfile } from "@/redux/userSlice";
import type { PricingDetailsResponse } from "@/features/partner/onboarding/types";
import VehicleIcon from "@/features/user/components/VehicleIcon";
import PricingForm from "@/features/partner/onboarding/components/PricingForm";
import styles from "./partner-home.module.css";

const currencyFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const money = (value: number | null) => value === null
  ? "Not set"
  : currencyFormatter.format(value);

export default function PartnerHome({ user, onViewOnboarding }: {
  user: UserProfile;
  onViewOnboarding: () => void;
}) {
  const [details, setDetails] = useState<PricingDetailsResponse | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pricingOpen, setPricingOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    axios.get<PricingDetailsResponse>("/api/partner/onboarding/pricing", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setDetails(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  const live = details?.vehicleReview.status === "approved" && details.isActive === true;
  const firstName = user.name.trim().split(/\s+/)[0] || "partner";

  return (
    <>
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.heading}>
          <div>
            <p className={styles.eyebrow}>YOUR PARTNER HOME</p>
            <h1>Welcome back, {firstName}<span>.</span></h1>
            <p>Your vehicle. Your business. All in one place.</p>
          </div>
          <span className={styles.verified}><BadgeCheck size={17} /> Verified partner</span>
        </header>

        <section className={styles.hero} aria-labelledby="partner-ready-title">
          <div className={styles.heroCopy}>
            <span className={styles.heroLabel}><span /> ONBOARDING COMPLETE</span>
            <h2 id="partner-ready-title">You’re all set.<br /><span>Make your next move.</span></h2>
            <p>Every check is complete. Manage your vehicle, keep your fares up to date, and take care of the details from here.</p>
            <a href="#partner-vehicle" className={styles.primary}>View my vehicle <ArrowUpRight size={18} /></a>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={styles.orbit}><div className={styles.orbitInner}><ShieldCheck size={64} strokeWidth={1.3} /></div></div>
            <span className={styles.artBadge}><Check size={15} /> Ready for the road</span>
            <span className={styles.artCaption}>VERIFIED. APPROVED. ALL YOURS.</span>
          </div>
        </section>

        <div className={styles.workspace}>
          <section id="partner-vehicle" className={styles.card} aria-labelledby="vehicle-title">
            <div className={styles.cardHeading}>
              <div><p className={styles.eyebrow}>YOUR BUSINESS</p><h2 id="vehicle-title">My vehicle</h2></div>
              {details && <span className={live ? styles.live : styles.neutral}><span />{live ? "Live listing" : details.vehicleReview.status === "approved" ? "Listing inactive" : "In review"}</span>}
            </div>
            {error ? (
              <div className={styles.loadState} role="alert">
                <p>We couldn’t load your vehicle details.</p>
                <button type="button" className={styles.textButton} onClick={() => { setError(false); setAttempt(value => value + 1); }}><RefreshCw size={15} /> Try again</button>
              </div>
            ) : !details ? (
              <div className={styles.loadState} role="status"><LoaderCircle size={22} className="animate-spin" /><p>Loading your vehicle and fares…</p></div>
            ) : (
              <>
                <div className={styles.vehicle}>
                  <div className={styles.vehicleArt} aria-hidden="true"><VehicleIcon type={details.vehicle.type} size={100} /></div>
                  <div className={styles.vehicleInfo}>
                    <p className={styles.vehicleType}>{details.vehicle.type === "loading" ? "Loading vehicle" : details.vehicle.type}</p>
                    <h3>{details.vehicle.model}</h3>
                    <span className={styles.plate}>{details.vehicle.number}</span>
                    <p className={styles.listingNote}>{live ? "Your approved vehicle is published on Vehigo." : "Your listing is not currently live."}</p>
                  </div>
                </div>
                <div className={styles.fareHeading}><h3>Current fares</h3><span>USD</span></div>
                <dl className={styles.fares}>
                  <div><dt>Base fare</dt><dd>{money(details.pricing.baseFare)}</dd><span>per trip</span></div>
                  <div><dt>Distance rate</dt><dd>{money(details.pricing.pricePerKm)}</dd><span>per kilometre</span></div>
                  <div><dt>Waiting charge</dt><dd>{money(details.pricing.waitingCharge)}</dd><span>per minute</span></div>
                </dl>
                <div className={styles.vehicleActions}>
                  <Link href="/partner/onboarding/vehicle" className={styles.secondary}>Manage vehicle <ArrowUpRight size={16} /></Link>
                  <button type="button" onClick={() => setPricingOpen(true)} className={styles.textButton}>Edit pricing <ChevronRight size={16} /></button>
                </div>
                <p className={styles.editNote}>Changes to your vehicle or fares may require another review before your listing goes live again.</p>
              </>
            )}
          </section>

          <aside id="partner-account" className={styles.account}>
            <section className={styles.card} aria-labelledby="account-title">
              <div className={styles.cardHeading}><div><p className={styles.eyebrow}>THE ESSENTIALS</p><h2 id="account-title">Your account</h2></div><Wallet size={22} className={styles.mutedIcon} /></div>
              <Link href="/partner/onboarding/bank" className={styles.accountLink}><span className={styles.iconBox}><Banknote size={21} /></span><span><strong>Payout details</strong><small>View or update your bank account</small></span><ArrowUpRight size={17} /></Link>
              <Link href="/partner/onboarding/documents" className={styles.accountLink}><span className={styles.iconBox}><FileCheck2 size={21} /></span><span><strong>My documents</strong><small>Keep your information up to date</small></span><ArrowUpRight size={17} /></Link>
              <button type="button" onClick={onViewOnboarding} className={styles.accountLink}><span className={styles.iconBox}><BadgeCheck size={21} /></span><span><strong>Onboarding record</strong><small>All 8 stages completed</small></span><ArrowUpRight size={17} /></button>
            </section>
            <section className={styles.approvals} aria-labelledby="approval-title">
              <ShieldCheck size={25} strokeWidth={1.6} />
              <h2 id="approval-title">A strong start.</h2>
              <p>Your account has passed every onboarding check.</p>
              <ul>{["Application approved", "Video KYC verified", "Vehicle & pricing approved"].map(label => <li key={label}><Check size={16} />{label}</li>)}</ul>
              <button type="button" className={styles.textButton} onClick={onViewOnboarding}>View completed setup <ArrowDownLeft size={16} /></button>
            </section>
          </aside>
        </div>
        <p className={styles.footnote}><ShieldCheck size={15} /> You’re part of the Vehigo partner community. Here’s to the road ahead.</p>
      </div>
    </main>
    <PricingForm open={pricingOpen} onClose={() => setPricingOpen(false)} />
    </>
  );
}
