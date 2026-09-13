import Link from "next/link";
import { Check } from "lucide-react";
import styles from "./booking.module.css";

export default function FlowSteps({ step, editHref, completed = false, finalLabel = "Your trip" }: { step: 1 | 2 | 3; editHref?: string; completed?: boolean; finalLabel?: string }) {
  return <nav className={styles.steps} aria-label="Booking progress">
    {step === 2 && editHref ? <Link href={editHref}><span className={styles.completed}><Check size={13} /></span>Trip details</Link>
      : <span aria-current={step === 1 ? "step" : undefined}><span className={step > 1 ? styles.completed : styles.current}>{step > 1 ? <Check size={13} /> : "1"}</span>Trip details</span>}
    <i aria-hidden="true" />
    <span aria-current={step === 2 ? "step" : undefined}><span className={step > 2 ? styles.completed : step === 2 ? styles.current : styles.pending}>{step > 2 ? <Check size={13} /> : "2"}</span>Ride options</span>
    <i aria-hidden="true" />
    <span aria-current={step === 3 ? "step" : undefined}><span className={completed ? styles.completed : step === 3 ? styles.current : styles.pending}>{completed ? <Check size={13} /> : "3"}</span>{finalLabel}</span>
  </nav>;
}
