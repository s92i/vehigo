import type { Metadata } from "next";
import { ServicesPage } from "@/features/home/components/InformationPages";

export const metadata: Metadata = {
  title: "Our Services | Vehigo",
  description: "Explore bikes, autos, cars, cargo vehicles and trucks. Find the right Vehigo vehicle for your everyday trips, deliveries and bigger moves.",
};

export default function Page() { return <ServicesPage />; }
