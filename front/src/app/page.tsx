import { auth } from "@/auth";
import Footer from "@/components/layout/Footer";
import Nav from "@/components/layout/Nav";
import AdminDashboard from "@/features/admin/components/AdminDashboard";
import PublicHome from "@/features/home/components/PublicHome";
import PartnerDashboard from "@/features/partner/components/PartnerDashboard";

export default async function Home() {
  const session = await auth();
  const role = session?.user?.role;

  return (
    <div className="w-full min-h-screen bg-white">
      {role === "partner" ? (
        <>
          <Nav />
          <PartnerDashboard />
        </>
      ) : role === "admin" ? (
        <>
          <Nav />
          <AdminDashboard />
        </>
      ) : (
        <>
          <Nav />
          <PublicHome isRider={role === "user"} />
        </>
      )}
      <Footer showExplore={role !== "partner" && role !== "admin"} />
    </div>
  );
}
