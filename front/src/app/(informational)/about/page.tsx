import type { Metadata } from "next";
import { AboutPage } from "@/features/home/components/InformationPages";

export const metadata: Metadata = {
  title: "About Us | Vehigo",
  description: "Meet Vehigo: one place for everyday rides, deliveries and bigger moves. Your route, your choice of vehicle, your next journey.",
};

export default function Page() { return <AboutPage />; }
