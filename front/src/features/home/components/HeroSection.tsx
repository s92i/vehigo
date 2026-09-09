"use client";

import Image from "next/image";
import { ArrowDown, ArrowRight, Compass, MapPin, MoveUpRight } from "lucide-react";
import styles from "./home.module.css";

export default function HeroSection({ onBook }: { onBook: () => void }) {
  return <section className={styles.hero} aria-labelledby="hero-heading">
    <div className={styles.heroCopy}>
      <p className={styles.eyebrow}><span className={styles.statusDot} /> EVERY JOURNEY STARTS HERE</p>
      <h1 id="hero-heading">Life moves.<br />Let’s <span>go with it.</span></h1>
      <p className={styles.heroDescription}>Across the city. Beyond the everyday.<br />Find the right vehicle for wherever you’re headed.</p>
      <div className={styles.heroActions}>
        <button type="button" className={styles.primaryButton} onClick={onBook}>Find my ride <ArrowRight size={19} aria-hidden="true" /></button>
        <a className={styles.textLink} href="#vehicle-categories">Explore vehicles <ArrowDown size={16} aria-hidden="true" /></a>
      </div>
      <div className={styles.heroNote}><span className={styles.noteIcon}><Compass size={21} aria-hidden="true" /></span><p><strong>Small trips. Big possibilities.</strong><br />Bikes, cars, cargo, and everything in between.</p></div>
    </div>
    <div className={styles.heroVisual}>
      <Image src="/heroImage.jpg" alt="A vehicle navigation display showing the road ahead" fill priority sizes="(max-width: 760px) 100vw, 50vw" className={styles.heroPhoto} />
      <div className={styles.photoShade} />
      <div className={styles.visualTop}><span><span className={styles.statusDot} /> MADE FOR YOUR EVERYDAY</span><MoveUpRight size={24} aria-hidden="true" /></div>
      <div className={styles.visualCaption}><span>THE ROAD IS YOURS.</span><p>A new day.<br />A new direction.</p></div>
      <div className={styles.journeyCard}><span className={styles.journeyIcon}><MapPin size={22} aria-hidden="true" /></span><div><span>YOUR NEXT CHAPTER</span><strong>Where do you want to go?</strong></div><ArrowRight size={19} aria-hidden="true" /></div>
      <span className={styles.visualIndex}>01 / ENDLESS POSSIBILITIES</span>
    </div>
    <div className={styles.heroBottom}><span>ONE PLATFORM. EVERY KIND OF JOURNEY.</span><a href="#how-it-works">Discover how it works <ArrowDown size={14} aria-hidden="true" /></a></div>
  </section>;
}
