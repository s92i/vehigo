import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import TripExperience from "@/features/rides/components/TripExperience";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (session?.user?.role !== "user") redirect("/");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <TripExperience id={id} />;
}
