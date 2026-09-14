import { ArrowRight, CarFront, Check, ShieldCheck, Sparkles } from "lucide-react";
import type { SignupRole } from "../signup-role";
import styles from "./auth-modal.module.css";

export function SignupProgress({ step }: { step: 1 | 2 | 3 }) {
  return <ol className={styles.progress} aria-label="Registration progress">
    {["Your role", "Your details", "Verify"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} data-complete={step > index + 1}>
      <span>{step > index + 1 ? <Check size={13} aria-hidden="true" /> : index + 1}</span>{label}
    </li>)}
  </ol>;
}

export function SignupRoleChoice({ role, onChange, onContinue }: {
  role: SignupRole | null;
  onChange: (role: SignupRole) => void;
  onContinue: () => void;
}) {
  return <>
    <p className={styles.eyebrow}>A NEW WAY TO MOVE</p>
    <h2 className={styles.heading} tabIndex={-1} data-step-focus>Where will you<br />go with Vehigo?</h2>
    <p className={styles.description}>Choose how you’d like to get started. We’ll guide you from here.</p>
    <fieldset className={styles.roles}>
      <legend className="sr-only">Choose your account role</legend>
      {([
        { value: "user", Icon: CarFront, title: "I want to book rides", label: "USER ACCOUNT", description: "Find your vehicle, plan a trip, and get moving.", tags: "Book rides · Track your trips" },
        { value: "partner", Icon: Sparkles, title: "I want to be a partner", label: "PARTNER ACCOUNT", description: "List your vehicle and start accepting trips.", tags: "Manage your vehicle · Earn from trips" },
      ] as const).map(({ value, Icon, title, label, description, tags }) => <label className={styles.roleCard} key={value} data-selected={role === value}>
        <input type="radio" name="signup-role" value={value} checked={role === value} onChange={() => onChange(value)} />
        <span className={styles.roleIcon}><Icon size={24} strokeWidth={1.6} aria-hidden="true" /></span>
        <span className={styles.roleCopy}><span className={styles.roleLabel}>{label}</span><strong>{title}</strong><span className={styles.roleDescription}>{description}</span><span className={styles.roleTags}>{tags}</span></span>
        <span className={styles.selection} aria-hidden="true">{role === value && <Check size={13} strokeWidth={3} />}</span>
      </label>)}
    </fieldset>
    <button type="button" className={styles.primary} onClick={onContinue} disabled={!role}>Continue{role && ` as ${role === "partner" ? "a partner" : "a user"}`}<ArrowRight size={18} aria-hidden="true" /></button>
    <p className={styles.reassurance}><ShieldCheck size={15} aria-hidden="true" />Your journey starts with a verified account.</p>
  </>;
}
