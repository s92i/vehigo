import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import Nav from "@/components/layout/Nav";
import RiderRequest from "@/features/rides/components/RiderRequest";

export default async function Page() {
  const session = await auth();
  if (session?.user?.role !== "user") redirect("/");
  return <><Nav /><main className="mx-auto min-h-screen max-w-4xl px-6 pb-16 pt-36 text-[#193b30]">
    <h1 className="text-3xl font-semibold">My trips</h1><p className="mt-3 text-sm text-slate-500">Your latest request and trip status. Updates appear automatically.</p>
    <RiderRequest historyOnly /><Link href="/user/book" className="mt-6 inline-block underline">Plan a trip</Link>
  </main></>;
}
