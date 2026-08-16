import { VideoOff } from "lucide-react";
import Link from "next/link";

export default function VideoKycPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100">
          <VideoOff size={24} />
        </span>
        <h1 className="mt-5 text-2xl font-bold">Video verification is not required</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Partner applications currently use document review. You can follow
          your application status from the partner dashboard.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white"
        >
          Return to dashboard
        </Link>
      </section>
    </main>
  );
}
