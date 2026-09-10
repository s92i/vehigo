import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import Nav from "@/components/layout/Nav";
import TripHistory from "@/features/rides/components/TripHistory";
import styles from "@/features/rides/components/trip-history.module.css";

export default async function Page() {
  const session = await auth();
  if (session?.user?.role !== "partner") redirect("/");
  return <><Nav /><main className={styles.historyPage}>
    <Link className={styles.back} href="/partner/dashboard">← Partner dashboard</Link>
    <header className={styles.pageHeading}><p className={styles.eyebrow}>YOUR JOURNEYS</p><h1>Trip history</h1><p>Review your past trips, routes, and saved fare estimates. All prices are in USD.</p></header>
    <TripHistory role="partner" />
  </main></>;
}
