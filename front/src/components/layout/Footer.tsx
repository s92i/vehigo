import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export default function Footer({ showExplore = true }: { showExplore?: boolean }) {
  return (
    <footer className="w-full bg-[#142c24] text-white" style={{ fontFamily: "var(--font-geist-sans), Arial, sans-serif" }}>
      <div className="mx-auto max-w-[1320px] px-6 pb-7 pt-12 sm:px-12">
        <div className="flex flex-col justify-between gap-8 border-b border-white/15 pb-10 sm:flex-row sm:items-start">
          <div>
            <Link href="/" aria-label="Vehigo home" className="text-3xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">vehigo<span className="text-[#cbe6a4]">.</span></Link>
            <p className="mt-3 max-w-xs text-xs leading-7 text-[#b7ccc1]">For the everyday and the out of the ordinary.<br />Your next journey starts with a choice.</p>
          </div>
          {showExplore && <nav aria-label="Footer navigation" className="flex flex-wrap gap-7 text-xs text-[#d3e3d9]">
            <Link href="/services" className="flex items-center gap-2 py-2 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">Our Services <ArrowUpRight size={14} aria-hidden="true" /></Link>
            <Link href="/about" className="flex items-center gap-2 py-2 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">About Us <ArrowUpRight size={14} aria-hidden="true" /></Link>
            <Link href="/#vehicle-categories" className="flex items-center gap-2 py-2 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">Explore vehicles <ArrowUpRight size={14} aria-hidden="true" /></Link>
            <Link href="/#how-it-works" className="flex items-center gap-2 py-2 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">How it works <ArrowUpRight size={14} aria-hidden="true" /></Link>
          </nav>}
        </div>
        <div className="flex flex-col justify-between gap-3 pt-6 text-[10px] text-[#b7ccc1] sm:flex-row">
          <p>© {new Date().getFullYear()} Vehigo. All rights reserved.</p>
          <p>Life moves. Let’s go with it.</p>
        </div>
      </div>
    </footer>
  );
}
