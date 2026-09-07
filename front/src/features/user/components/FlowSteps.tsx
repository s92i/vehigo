import Link from "next/link";
import { Check } from "lucide-react";
import styles from "./booking.module.css";

export default function FlowSteps({ step, editHref }: { step: 1 | 2; editHref?: string }) {
  return <nav className={styles.steps} aria-label="Booking progress">
    {step === 2 && editHref ? <Link href={editHref}><span className={styles.completed}><Check size={13} /></span>Trip details</Link>
      : <span aria-current="step"><span className={styles.current}>1</span>Trip details</span>}
    <i aria-hidden="true" />
    <span aria-current={step === 2 ? "step" : undefined}><span className={step === 2 ? styles.current : styles.pending}>2</span>Ride options</span>
  </nav>;
}
