"use client";

import { ArrowRight, ArrowUpRight, CarTaxiFront } from "lucide-react";
import { VEHICLE_OPTIONS } from "@/features/user/booking";
import VehicleIcon from "@/features/user/components/VehicleIcon";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import styles from "./home.module.css";

const categoryDetails = {
  bike: { title: "Bikes", tag: "TRAVEL LIGHT", text: "A quick way through your everyday." },
  auto: { title: "Autos", tag: "LOCAL FAVORITE", text: "An easy choice for the city." },
  car: { title: "Cars", tag: "GO IN COMFORT", text: "More comfort for wherever life leads." },
  loading: { title: "Cargo", tag: "MAKE YOUR MOVE", text: "For deliveries and small moves." },
  truck: { title: "Trucks", tag: "THINK BIGGER", text: "More room for the bigger things." },
} satisfies Record<VehicleType, { title: string; tag: string; text: string }>;

export default function VehicleSlider({ onSelect }: { onSelect: (vehicle?: VehicleType) => void }) {
  return <section id="vehicle-categories" className={`${styles.section} ${styles.fleet}`} aria-labelledby="fleet-heading">
    <div className={styles.sectionHeading}>
      <div><p className={styles.eyebrow}>YOUR JOURNEY. YOUR CHOICE.</p><h2 id="fleet-heading">Different plans.<br /><span>The right vehicle.</span></h2></div>
      <p>Something for the daily dash, the extra baggage, and everything life has in store.</p>
    </div>
    <div className={styles.categories}>
      <button type="button" className={`${styles.category} ${styles.allVehicles}`} onClick={() => onSelect()} aria-label="Book any vehicle">
        <span className={styles.categoryTop}><span>FIND YOUR FIT</span><ArrowUpRight size={19} aria-hidden="true" /></span>
        <span className={styles.vehicleArt}><CarTaxiFront size={68} strokeWidth={1.2} aria-hidden="true" /></span>
        <span className={styles.categoryTitle}>All vehicles</span><span className={styles.categoryDescription}>One place. So many ways to go.</span>
        <span className={styles.cardAction}>Explore the options <ArrowRight size={15} aria-hidden="true" /></span>
      </button>
      {VEHICLE_OPTIONS.map(option => {
        const category = categoryDetails[option.id];
        return <button type="button" key={option.id} onClick={() => onSelect(option.id)} className={styles.category} aria-label={`Book ${category.title.toLowerCase()}`}>
          <span className={styles.categoryTop}><span>{category.tag}</span><ArrowUpRight size={19} aria-hidden="true" /></span>
          <span className={styles.vehicleArt}><VehicleIcon type={option.id} size={68} /></span>
          <span className={styles.categoryTitle}>{category.title}</span><span className={styles.categoryDescription}>{category.text}</span>
          <span className={styles.cardAction}>Plan a trip <ArrowRight size={15} aria-hidden="true" /></span>
        </button>;
      })}
    </div>
    <div className={styles.fleetFoot}><p><span />A little further. A little easier. A vehicle that fits.</p><span>Pick a category to start your trip <ArrowUpRight size={15} aria-hidden="true" /></span></div>
  </section>;
}
