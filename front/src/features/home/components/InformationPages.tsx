"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Check, Compass, MapPin, Route, SlidersHorizontal } from "lucide-react";
import AuthModal from "@/features/auth/components/AuthModal";
import { useAppSelector } from "@/redux/store";
import type { VehicleType } from "@/features/partner/onboarding/validation";
import VehicleSlider from "./VehicleSlider";
import home from "./home.module.css";
import styles from "./information.module.css";

function useBooking() {
  const [authOpen, setAuthOpen] = useState(false);
  const { userData } = useAppSelector(state => state.user);
  const router = useRouter();
  return {
    authOpen,
    closeAuth: () => setAuthOpen(false),
    book: (vehicle?: VehicleType) => {
      if (!userData) setAuthOpen(true);
      else if (userData.role === "user") router.push(vehicle ? `/user/book?vehicle=${vehicle}` : "/user/book");
      else router.push(userData.role === "partner" ? "/partner/dashboard" : "/");
    },
  };
}

function JourneyArt({ about = false }: { about?: boolean }) {
  return <div className={styles.journeyArt} aria-hidden="true">
    <div className={styles.artTop}><span><i />{about ? "A LITTLE CLOSER. EVERY DAY." : "ONE PLATFORM. MORE POSSIBILITIES."}</span><ArrowUpRight size={25} /></div>
    <div className={styles.artTitle}>{about ? <>Connecting places.<br /><em>Making room for life.</em></> : <>From here.<br /><em>To whatever’s next.</em></>}</div>
    <div className={styles.routeMap}>
      <svg viewBox="0 0 480 200" fill="none" preserveAspectRatio="xMidYMid meet">
        <path d="M-20 60H110Q145 60 145 95V145Q145 175 180 175H290Q325 175 325 140V65Q325 30 360 30H500" stroke="white" strokeOpacity=".07" strokeWidth="42" />
        <path d="M65 60H110Q145 60 145 95V145Q145 175 180 175H290Q325 175 325 140V65Q325 30 360 30H415" stroke="#a8d6bc" strokeWidth="2" strokeDasharray="5 7" />
        <circle cx="65" cy="60" r="18" fill="#243e35" stroke="#96bfa8" /><circle cx="65" cy="60" r="5" fill="#d7efbf" />
        <circle cx="415" cy="30" r="18" fill="#205bea" /><path d="m408 30 7-7 7 7m-7-7v14" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={styles.routeStart}>YOUR EVERYDAY</span><span className={styles.routeEnd}>YOUR NEXT CHAPTER</span>
    </div>
    <div className={styles.artBottom}><Compass size={19} /><span>A choice for every kind of journey.</span><span>01 — ∞</span></div>
  </div>;
}

function ClosingNote({ onBook }: { onBook: () => void }) {
  return <section className={styles.closing} aria-labelledby="next-journey">
    <div><p className={home.eyebrow}>YOUR NEXT CHAPTER STARTS HERE</p><h2 id="next-journey">Got a destination in mind?</h2><p>Choose your vehicle. Add your route. Let’s get moving.</p></div>
    <button type="button" className={home.primaryButton} onClick={onBook}>Book a Ride <ArrowRight size={18} aria-hidden="true" /></button>
  </section>;
}

export function ServicesPage() {
  const booking = useBooking();
  return <main className={`${home.home} ${styles.page}`}>
    <section className={styles.hero} aria-labelledby="services-heading">
      <div className={styles.heroCopy}>
        <p className={home.eyebrow}><span className={home.statusDot} />OUR SERVICES</p>
        <h1 id="services-heading">Whatever the plan.<br /><span>We have a way.</span></h1>
        <p className={styles.description}>The morning commute. A delivery across town. A move to somewhere new. Find a vehicle that fits your day, all in one place.</p>
        <div className={home.heroActions}><button type="button" className={home.primaryButton} onClick={() => booking.book()}>Book a Ride <ArrowRight size={18} aria-hidden="true" /></button><a href="#vehicle-categories" className={home.textLink}>Find your fit <ArrowUpRight size={17} aria-hidden="true" /></a></div>
        <div className={styles.heroNotes}><span><Check size={15} />Five vehicle categories</span><span><Check size={15} />Your pickup. Your destination.</span></div>
      </div>
      <JourneyArt />
    </section>
    <VehicleSlider onSelect={booking.book} />
    <section className={styles.explainer} aria-labelledby="service-details">
      <div><p className={home.eyebrow}>A LITTLE LESS GUESSWORK</p><h2 id="service-details">Know your options.<br /><span>Then make your move.</span></h2></div>
      <div className={styles.details}>{[
        { Icon: SlidersHorizontal, title: "A vehicle that fits", text: "Choose a bike, auto or car for your ride, or cargo and trucks for the things you need to move." },
        { Icon: MapPin, title: "A trip built around you", text: "Set your pickup and drop-off, then explore available vehicles for your route." },
        { Icon: Route, title: "A clearer view of your journey", text: "Review estimated fares before requesting a ride, and follow your trip from My trips." },
      ].map(({ Icon, title, text }) => <article key={title}><span className={styles.detailIcon}><Icon size={21} aria-hidden="true" /></span><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
    </section>
    <ClosingNote onBook={() => booking.book()} />
    <AuthModal open={booking.authOpen} onClose={booking.closeAuth} />
  </main>;
}

export function AboutPage() {
  const booking = useBooking();
  return <main className={`${home.home} ${styles.page}`}>
    <section className={styles.hero} aria-labelledby="about-heading">
      <div className={styles.heroCopy}>
        <p className={home.eyebrow}><span className={home.statusDot} />ABOUT VEHIGO</p>
        <h1 id="about-heading">Life keeps moving.<br /><span>So do we.</span></h1>
        <p className={styles.description}>We believe getting from one place to another should make room for the things that matter. The people you meet. The plans you make. The everyday moments in between.</p>
        <Link href="/services" className={home.primaryButton}>Explore our services <ArrowRight size={18} aria-hidden="true" /></Link>
        <div className={styles.heroNotes}><span><Compass size={17} />Made for your everyday. Ready for what’s next.</span></div>
      </div>
      <JourneyArt about />
    </section>
    <section className={styles.story} aria-labelledby="story-heading">
      <div><p className={home.eyebrow}>THE IDEA BEHIND VEHIGO</p><h2 id="story-heading">Many reasons to go.<br /><span>One place to start.</span></h2></div>
      <div><p>No two days look quite the same. Sometimes you’re travelling light. Sometimes you need a little more comfort. And sometimes, it’s your belongings that need a ride.</p><p>Vehigo brings bikes, autos, cars, cargo vehicles and trucks together so you can choose what works for your journey. We connect riders with vehicle partners and make it easier to plan your route, explore your options and manage your trips.</p><Link href="/services" className={home.textLink}>Find your way with Vehigo <ArrowUpRight size={17} aria-hidden="true" /></Link></div>
    </section>
    <section className={styles.valuesSection} aria-labelledby="values-heading">
      <p className={home.eyebrow}>WHAT GUIDES US</p><h2 id="values-heading">Built around real life.</h2>
      <div className={styles.values}>{[
        { Icon: Compass, title: "Choice for your day", text: "Different journeys need different vehicles. You choose the one that makes sense for you." },
        { Icon: SlidersHorizontal, title: "Keep it simple", text: "From choosing a vehicle to reviewing your route, each step should feel clear and easy to follow." },
        { Icon: Route, title: "Move together", text: "Every journey connects a rider and a partner. We bring both sides together in one place." },
      ].map(({ Icon, title, text }, index) => <article key={title}><div className={styles.valueTop}><Icon size={25} aria-hidden="true" /><span>0{index + 1}</span></div><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>
    <ClosingNote onBook={() => booking.book()} />
    <AuthModal open={booking.authOpen} onClose={booking.closeAuth} />
  </main>;
}
