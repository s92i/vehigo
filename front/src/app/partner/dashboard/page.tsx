import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Nav from "@/components/layout/Nav";
import PartnerDashboard from "@/features/partner/components/PartnerDashboard";

export default async function Page() {
  const session = await auth();
  if (session?.user?.role !== "partner") redirect("/");
  return <><Nav /><PartnerDashboard showOperations /></>;
}
