import Link from "next/link";
import TripExperience from "@/features/rides/components/TripExperience";
import styles from "@/features/rides/components/checkout.module.css";

export const metadata = { title: "Checkout | Vehigo" };
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ rideId?: string }> }) {
  const { rideId } = await searchParams;
  if (!rideId || !/^[a-fA-F0-9]{24}$/.test(rideId)) return <main className={styles.page}><div className={styles.body}><div className={styles.heading}><p className={styles.eyebrow}>BOOKING</p><h1>Let’s find your trip.</h1><p>Open your current trip to review its fare and finish checkout, or start a new booking.</p></div><Link className={styles.primary} href="/user/trips">View my trips</Link><Link className={styles.cancel} href="/user/book">Start a new booking</Link></div></main>;
  return <TripExperience id={rideId} />;
}
