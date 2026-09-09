"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, MapPin, Route, SlidersHorizontal } from "lucide-react";
import { MotionConfig } from "motion/react";
import { useAppSelector } from "@/redux/store";
import AuthModal from "@/features/auth/components/AuthModal";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import HeroSection from "./HeroSection";
import VehicleSlider from "./VehicleSlider";
import styles from "./home.module.css";

const steps = [
  { Icon: SlidersHorizontal, title: "Find your fit", text: "A quick ride or a bigger move? Choose the vehicle that works for you." },
  { Icon: MapPin, title: "Make it your journey", text: "Add your pickup, destination, and a contact number for your trip." },
  { Icon: Route, title: "Explore your options", text: "Review your route and estimated fares before choosing your ride." },
];

export default function PublicHome({ isRider = false }: { isRider?: boolean }) {
  const [authOpen, setAuthOpen] = useState(false);
  const { userData } = useAppSelector(state => state.user);
  const router = useRouter();

  function book(vehicle?: VehicleType) {
    const role = userData?.role ?? (isRider ? "user" : null);
    if (role === "user") {
      router.push(vehicle ? `/user/book?vehicle=${vehicle}` : "/user/book");
    } else if (!role) {
      setAuthOpen(true);
    }
  }

  return <MotionConfig reducedMotion="user">
    <main className={styles.home}>
      <HeroSection onBook={() => book()} />
      <VehicleSlider onSelect={book} />
      <section id="how-it-works" className={`${styles.section} ${styles.how}`} aria-labelledby="how-heading">
        <div className={styles.sectionHeading}>
          <div><p className={styles.eyebrow}>LESS PLANNING. MORE GOING.</p><h2 id="how-heading">Your next trip,<br />in three simple steps.</h2></div>
          <p>From the everyday commute to something a little further. Getting started is easy.</p>
        </div>
        <div className={styles.steps}>{steps.map(({ Icon, title, text }, index) => <article className={styles.step} key={title}>
          <div className={styles.stepTop}><span className={styles.stepIcon}><Icon size={23} aria-hidden="true" /></span><span className={styles.stepNumber}>0{index + 1}</span></div>
          <h3>{title}</h3><p>{text}</p>
        </article>)}</div>
      </section>
      <section className={styles.cta} aria-labelledby="cta-heading">
        <div><p className={styles.eyebrow}>WHEREVER LIFE TAKES YOU</p><h2 id="cta-heading">A ride for your plans.<br />Room for possibilities.</h2><p>One place for your daily rides, deliveries, and bigger moves.</p><div className={styles.ctaNotes}><span><Check size={15} />Your choice of vehicle</span><span><Check size={15} />Your route, your way</span></div></div>
        <button type="button" onClick={() => book()} className={styles.lightButton}>Let’s get moving <ArrowRight size={18} aria-hidden="true" /></button>
      </section>
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </main>
  </MotionConfig>;
}
