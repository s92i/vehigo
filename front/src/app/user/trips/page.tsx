import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import Nav from "@/components/layout/Nav";
import RiderTrips from "@/features/rides/components/RiderTrips";
import styles from "@/features/rides/components/trip-history.module.css";

export default async function Page() {
  const session = await auth();
  if (session?.user?.role !== "user") redirect("/");
  return <><Nav /><main className={styles.historyPage}>
    <header className={styles.pageHeading}><p className={styles.eyebrow}>YOUR JOURNEYS</p><h1>My trips</h1><p>Your current request and past trips, all in one place.</p></header>
    <RiderTrips /><Link href="/user/book" className={styles.primary}>Plan a trip</Link>
  </main></>;
}
