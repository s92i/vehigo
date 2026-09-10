"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Bike,
  Car,
  ChevronRight,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { signOut } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setUserData } from "@/redux/userSlice";
import { useAppDispatch, useAppSelector } from "@/redux/store";
import AuthModal from "@/features/auth/components/AuthModal";
import styles from "./nav.module.css";

const NAV_ITEMS = [
  { label: "Home", href: "/" },
  { label: "Our Services", href: "/services" },
  { label: "About Us", href: "/about" },
];

type OpenPanel = "navigation" | "profile" | null;

const Nav = () => {
  const pathName = usePathname();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { userData } = useAppSelector((state) => state.user);

  const [authOpen, setAuthOpen] = useState(false);
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const displayName = userData?.name?.trim() || "Account";
  const userInitial = displayName.charAt(0).toUpperCase();
  const role = userData?.role ?? "user";
  const navItems = role === "partner" ? [] : NAV_ITEMS;

  const roleDetails = {
    user: {
      label: "Rider",
      description: "Ready for your next journey",
      badge: "bg-sky-400/10 text-sky-200 ring-sky-300/20",
    },
    partner: {
      label: "Partner",
      description: "Your trips, location and vehicle",
      badge: "bg-amber-300/10 text-amber-100 ring-amber-200/20",
    },
    admin: {
      label: "Administrator",
      description: "Platform control centre",
      badge: "bg-violet-300/10 text-violet-100 ring-violet-200/20",
    },
  }[role];

  const roleActions =
    role === "admin"
      ? [
          {
            label: "Admin dashboard",
            description: "Manage the platform",
            href: "/",
            icon: ShieldCheck,
          },
        ]
      : role === "partner"
        ? [
            {
              label: "Partner dashboard",
              description: "Trip requests, location and availability",
              href: "/partner/dashboard",
              icon: LayoutDashboard,
            },
            { label: "Trip history", description: "Your completed and cancelled trips", href: "/partner/trips", icon: Car },
          ]
        : [{ label: "My trips", description: "View your requests and current trip", href: "/user/trips", icon: Car }];

  useEffect(() => {
    if (!openPanel) {
      return;
    }

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        setOpenPanel(null);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPanel(null);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openPanel]);

  const togglePanel = (panel: Exclude<OpenPanel, null>) => {
    setOpenPanel((currentPanel) => (currentPanel === panel ? null : panel));
  };

  const openAuthModal = () => {
    setOpenPanel(null);
    setAuthOpen(true);
  };

  const handlePartnerOnboarding = () => {
    setOpenPanel(null);
    router.push("/partner/onboarding/vehicle");
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);

    try {
      await signOut({ redirect: false });
      dispatch(setUserData(null));
      setOpenPanel(null);
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const isActiveLink = (href: string) =>
    href === "/" ? pathName === href : pathName.startsWith(href);

  return (
    <>
      <AnimatePresence>
        {openPanel && (
          <motion.button
            type="button"
            aria-label="Close navigation overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-40 cursor-default bg-black/60 backdrop-blur-[2px] lg:hidden"
            onClick={() => setOpenPanel(null)}
          />
        )}
      </AnimatePresence>

      <motion.div
        ref={navRef}
        initial={{ y: -48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="fixed left-1/2 top-3 z-50 w-[calc(100%-1.25rem)] max-w-6xl -translate-x-1/2 text-white sm:top-4 sm:w-[94%] md:w-[90%]"
      >
        <div className="relative flex min-h-[68px] items-center justify-between rounded-[1.7rem] border border-white/10 bg-[#111c19]/95 px-4 py-2.5 shadow-[0_8px_28px_rgba(15,35,25,0.15)] backdrop-blur-xl sm:px-5 md:min-h-[72px] md:rounded-full md:px-7">
          <Link
            href="/"
            aria-label="Vehigo home"
            className="relative z-10 flex shrink-0 items-center gap-1"
            onClick={() => setOpenPanel(null)}
          >
            <Image
              src="/logo0.png"
              alt="Vehigo"
              width={72}
              height={42}
              priority
              className="h-auto w-[38px] object-contain min-[380px]:w-[48px] sm:w-[68px]"
            />
            <span className="hidden text-sm font-semibold tracking-tight min-[360px]:inline sm:text-base">vehigo<span className="text-emerald-300">.</span></span>
          </Link>

          {navItems.length > 0 && <nav
            aria-label="Primary navigation"
            className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-white/[0.06] bg-white/[0.04] p-1 lg:flex"
          >
            {navItems.map((item) => {
              const active = isActiveLink(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 ${
                    active ? "text-white" : "text-white/55 hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-active-nav"
                      className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-inset ring-white/10"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 32,
                      }}
                    />
                  )}
                  <span className="relative">{item.label}</span>
                </Link>
              );
            })}
          </nav>}

          <div className="relative z-10 ml-auto flex items-center gap-1 sm:gap-3">
            {role === "user" && (
              <button
                type="button"
                className={styles.bookButton}
                onClick={() => {
                  setOpenPanel(null);
                  if (userData) router.push("/user/book");
                  else openAuthModal();
                }}
              >
                Book a Ride
                <span className={styles.bookArrow}><ArrowUpRight size={16} aria-hidden="true" /></span>
              </button>
            )}
            {!userData ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="shrink-0 cursor-pointer whitespace-nowrap rounded-full bg-white px-4 py-2 text-sm font-semibold text-black shadow-[0_6px_22px_rgba(255,255,255,0.13)] transition-colors hover:bg-white/90 sm:px-5"
                onClick={openAuthModal}
              >
                Log in
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className={`relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-sm font-bold text-black shadow-[0_0_0_1px_rgba(255,255,255,0.14),0_8px_22px_rgba(0,0,0,0.35)] transition-shadow ${
                  openPanel === "profile"
                    ? "ring-2 ring-white/40 ring-offset-2 ring-offset-black"
                    : ""
                }`}
                onClick={() => togglePanel("profile")}
                aria-label={`${openPanel === "profile" ? "Close" : "Open"} profile menu for ${displayName}`}
                aria-expanded={openPanel === "profile"}
                aria-controls="profile-menu"
                aria-haspopup="menu"
              >
                {userInitial || <UserRound size={19} />}
              </motion.button>
            )}

            {navItems.length > 0 && <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => togglePanel("navigation")}
              aria-label={`${openPanel === "navigation" ? "Close" : "Open"} navigation menu`}
              aria-expanded={openPanel === "navigation"}
              aria-controls="mobile-navigation"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white sm:h-10 sm:w-10 lg:hidden"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={openPanel === "navigation" ? "close" : "menu"}
                  initial={{ opacity: 0, rotate: -70, scale: 0.75 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 70, scale: 0.75 }}
                  transition={{ duration: 0.15 }}
                  className="flex"
                >
                  {openPanel === "navigation" ? (
                    <X size={25} strokeWidth={1.9} />
                  ) : (
                    <Menu size={25} strokeWidth={1.9} />
                  )}
                </motion.span>
              </AnimatePresence>
            </motion.button>}
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {openPanel === "navigation" && (
            <motion.nav
              id="mobile-navigation"
              key="mobile-navigation"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, y: -12, scaleY: 0.9 }}
              animate={{ opacity: 1, y: 0, scaleY: 1 }}
              exit={{ opacity: 0, y: -10, scaleY: 0.94 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: "top" }}
              className="absolute left-0 right-0 top-[calc(100%+0.65rem)] overflow-hidden rounded-[1.55rem] border border-white/10 bg-[#0a0a0a]/95 p-2 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-xl lg:hidden"
            >
              {navItems.map((item, index) => {
                const active = isActiveLink(item.href);

                return (
                  <motion.div
                    key={item.href}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.04 + index * 0.045 }}
                  >
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpenPanel(null)}
                      className={`group flex min-h-14 items-center justify-between rounded-2xl border-b border-white/[0.06] px-5 text-base font-medium transition-colors last:border-b-0 ${
                        active
                          ? "bg-white/[0.08] text-white"
                          : "text-white/72 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <span>{item.label}</span>
                      <ChevronRight
                        size={18}
                        className={`transition-transform duration-200 group-hover:translate-x-1 ${active ? "opacity-80" : "opacity-35"}`}
                      />
                    </Link>
                  </motion.div>
                );
              })}
            </motion.nav>
          )}

          {openPanel === "profile" && userData && (
            <motion.div
              id="profile-menu"
              key="profile-menu"
              role="menu"
              aria-label={`${displayName}'s profile menu`}
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: "top right" }}
              className="absolute right-0 top-[calc(100%+0.65rem)] w-full overflow-hidden rounded-[1.55rem] border border-white/10 bg-[#0b0b0d]/95 text-white shadow-[0_26px_80px_rgba(0,0,0,0.68)] backdrop-blur-2xl sm:w-[360px]"
            >
              <div className="relative overflow-hidden px-5 pb-5 pt-5">
                <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-white/[0.08] blur-3xl" />
                <div className="relative flex items-start gap-3.5">
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-white to-white/70 text-lg font-bold text-black shadow-[0_8px_30px_rgba(255,255,255,0.12)]">
                    {userInitial || <UserRound size={20} />}
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold text-white">
                          {displayName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-white/45">
                          {userData.email}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ring-1 ring-inset ${roleDetails.badge}`}
                      >
                        {roleDetails.label}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-white/35">
                      {roleDetails.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-y border-white/[0.07] bg-white/[0.025] p-2">
                {roleActions.map((action, index) => {
                  const Icon = action.icon;

                  return (
                    <motion.div
                      key={action.href}
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.04 + index * 0.05 }}
                      whileHover={{ x: 3 }}
                    >
                      <Link
                        href={action.href}
                        role="menuitem"
                        onClick={() => setOpenPanel(null)}
                        className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.06] text-white/80 transition-colors group-hover:bg-white/10 group-hover:text-white">
                          <Icon size={18} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-white/90">
                            {action.label}
                          </span>
                          <span className="mt-0.5 block text-xs text-white/38">
                            {action.description}
                          </span>
                        </span>
                        <ChevronRight
                          size={17}
                          className="text-white/25 transition-colors group-hover:text-white/65"
                        />
                      </Link>
                    </motion.div>
                  );
                })}
              </div>

              {role === "user" && (
                <div className="px-3 pt-3">
                  <motion.div
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.985 }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handlePartnerOnboarding}
                      className="group relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-white/[0.1] to-white/[0.04] px-3 py-3 text-left"
                    >
                      <div className="flex -space-x-1.5">
                        {[Bike, Car, Truck].map((Icon, index) => (
                          <span
                            key={index}
                            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#171719] bg-white text-black"
                          >
                            <Icon size={13} />
                          </span>
                        ))}
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          Become a partner
                          <Sparkles size={13} className="text-amber-200" />
                        </span>
                        <span className="mt-0.5 block text-[11px] text-white/42">
                          List vehicles and start earning
                        </span>
                      </span>
                      <ChevronRight
                        size={17}
                        className="text-white/35 transition-transform group-hover:translate-x-0.5"
                      />
                    </button>
                  </motion.div>
                </div>
              )}

              <div className="p-3">
                <motion.button
                  type="button"
                  role="menuitem"
                  whileTap={{ scale: 0.985 }}
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-white/60 transition-colors hover:bg-red-400/[0.09] hover:text-red-200 disabled:cursor-wait disabled:opacity-60"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.05]">
                    {isLoggingOut ? (
                      <LoaderCircle size={17} className="animate-spin" />
                    ) : (
                      <LogOut size={17} />
                    )}
                  </span>
                  {isLoggingOut ? "Signing out…" : "Sign out"}
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
};

export default Nav;
