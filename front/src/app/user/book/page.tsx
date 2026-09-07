"use client";

import { VehicleType } from "@/features/partner/onboarding/validation";
import axios from "axios";
import {
  ArrowLeft,
  Bike,
  Car,
  CheckCircle,
  ChevronRight,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Truck,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const stepVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0 },
};

const VEHICLES = [
  {
    id: "bike",
    label: "Bike",
    Icon: Bike,
    desc: "Quick & affordable",
  },
  {
    id: "auto",
    label: "Auto",
    Icon: Car,
    desc: "Everyday rides",
  },
  {
    id: "car",
    label: "Car",
    Icon: Car,
    desc: "Everyday rides",
  },
  {
    id: "loading",
    label: "Loading",
    Icon: Truck,
    desc: "Small cargo",
  },
  {
    id: "truck",
    label: "Truck",
    Icon: Truck,
    desc: "Heavy transport",
  },
];

type Place = {
  id: string;
  name: string;
  city?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  lat: number;
  lng: number;
};

function Page() {
  const router = useRouter();

  const [vehicle, setVehicle] = useState<VehicleType>();
  const [mobile, setMobile] = useState("");
  const [pickup, setPickup] = useState("");
  const [drop, setDrop] = useState("");
  const [pickupCountry, setPickupCountry] = useState("");
  const [pickupLat, setPickupLat] = useState<number>();
  const [pickupLon, setPickupLon] = useState<number>();
  const [dropCountry, setDropCountry] = useState("");
  const [dropLat, setDropLat] = useState<number>();
  const [dropLon, setDropLon] = useState<number>();
  const [locating, setLocating] = useState(false);
  const [pickupSuggestions, setPickupSuggestions] = useState<Place[]>([]);
  const [dropSuggestions, setDropSuggestions] = useState<Place[]>([]);

  const progress = [!!vehicle, mobile.length === 10, !!pickup, !!drop].filter(
    Boolean,
  ).length;
  const canContinue = !!(
    vehicle &&
    mobile &&
    pickup &&
    drop &&
    pickupLat &&
    pickupLon &&
    dropLat &&
    dropLon
  );

  const searchAddress = async (
    q: string,
    setResults: (r: Place[]) => void,
    restrict?: string | null,
  ) => {
    try {
      if (!q || q.trim().length < 3) {
        setResults([]);
        return;
      }

      const { data } = await axios.get(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(q.trim())}&limit=8&lang=en`,
      );
      let results: Place[] = (data.features ?? []).map((f: any) => ({
        id: String(f.properties.osm_id),
        name: f.properties.name,
        city: f.properties.city,
        state: f.properties.state,
        country: f.properties.country,
        countryCode: f.properties.countrycode,
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
      }));
      if (restrict) {
        results = results.filter((r) => r.country == restrict);
      }
      setResults(results);
    } catch (error) {
      setResults([]);
    }
  };

  const suggestion = (p: Place) =>
    [p.name, p.city, p.state, p.country].filter(Boolean).join(",");

  const useCurrentLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const { data } = await axios.get(
          `https://photon.komoot.io/reverse?lon=${coords.longitude}&lat=${coords.latitude}`,
        );

        if (data.features.length) {
          const p = data.features[0].properties;
          const address = [p.name, p.street, p.city, p.state, p.country]
            .filter(Boolean)
            .join(",");
          setPickup(address);
          setPickupCountry(p.country);
          setPickupLat(coords.latitude);
          setPickupLon(coords.longitude);
          setPickupSuggestions([]);
          setLocating(false);
        }
      } catch (error) {
        setLocating(false);
      }
    });
  };

  const handleMobileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value.replace(/\D/g, "").slice(0, 10);
    setMobile(value);
  };

  return (
    <div className="min-h-screen bg-zinc-100 flex items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.5,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="w-full max-w-md"
      >
        <div className="flex items-center gap-4 mb-6 px-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            className="w-11 h-11 rounded-2xl bg-white border border-zinc-200 shadow-sm flex items-center justify-center hover:bg-zinc-50 transition-colors flex-shrink-0 cursor-pointer"
            onClick={() => router.push("/")}
            aria-label="Go back"
          >
            <ArrowLeft size={16} className="text-zinc-900" />
          </motion.button>

          <div className="flex-1 min-w-0">
            <h1 className="text-zinc-900 text-xl font-black tracking-tight">
              Book a Ride
            </h1>

            <p className="text-zinc-400 text-xs mt-0.5">
              Fill in the details below
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {[0, 1, 2, 3].map((_, i) => (
              <motion.div
                key={i}
                animate={{
                  width: i < progress ? 20 : 8,
                  backgroundColor: i < progress ? "#09090b" : "#d4d4d8",
                }}
                transition={{ duration: 0.3 }}
                className="h-2 rounded-full"
              />
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-zinc-200 shadow-[0_8px_40px_rgba(0,0,0,0.08)] overflow-visible">
          <div className="h-1 bg-zinc-900 w-[90%] m-auto" />

          <div className="p-6 space-y-7">
            <motion.section
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              transition={{ delay: 0.05 }}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-5 h-5 rounded-full bg-zinc-900 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-[9px] font-black leading-none">
                    1
                  </span>
                </div>

                <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest whitespace-nowrap">
                  Choose Vehicle
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {VEHICLES.map((v, i) => {
                  const active = vehicle === v.id;

                  return (
                    <motion.button
                      type="button"
                      key={v.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: 0.07 + i * 0.05,
                      }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setVehicle(v.id as VehicleType)}
                      className={`relative w-full min-h-[74px] p-3.5 rounded-2xl border flex items-center gap-3 text-left transition-all duration-200 cursor-pointer ${
                        active
                          ? "bg-zinc-900 border-zinc-900 shadow-lg"
                          : "bg-zinc-50 border-zinc-200 hover:border-zinc-400 hover:bg-zinc-100"
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors duration-200 ${
                          active ? "bg-white" : "bg-zinc-200"
                        }`}
                      >
                        <v.Icon
                          size={18}
                          strokeWidth={1.8}
                          className={active ? "text-zinc-900" : "text-zinc-600"}
                        />
                      </div>

                      <div className="min-w-0 pr-4">
                        <p
                          className={`text-sm font-bold truncate transition-colors ${
                            active ? "text-white" : "text-zinc-900"
                          }`}
                        >
                          {v.label}
                        </p>

                        <p
                          className={`text-[10px] truncate mt-0.5 transition-colors ${
                            active ? "text-zinc-400" : "text-zinc-400"
                          }`}
                        >
                          {v.desc}
                        </p>
                      </div>

                      {active && (
                        <motion.div
                          initial={{
                            scale: 0,
                            opacity: 0,
                          }}
                          animate={{
                            scale: 1,
                            opacity: 1,
                          }}
                          transition={{
                            type: "spring",
                            stiffness: 400,
                            damping: 22,
                          }}
                          className="absolute top-2.5 right-2.5"
                        >
                          <CheckCircle
                            size={14}
                            className="text-white fill-white/20"
                          />
                        </motion.div>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </motion.section>

            <div className="my-6 h-px bg-zinc-200" />

            <motion.section
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              transition={{ delay: 0.15 }}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-5 h-5 rounded-full bg-zinc-900 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-[9px] font-black leading-none">
                    2
                  </span>
                </div>

                <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest whitespace-nowrap">
                  Mobile
                </p>

                {mobile.length === 10 && (
                  <motion.div
                    initial={{
                      opacity: 0,
                      scale: 0.7,
                    }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                    }}
                    className="ml-auto"
                  >
                    <CheckCircle size={15} className="text-zinc-900" />
                  </motion.div>
                )}
              </div>

              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-zinc-100 flex items-center justify-center pointer-events-none">
                  <Phone
                    size={16}
                    strokeWidth={1.8}
                    className="text-zinc-500"
                  />
                </div>

                <input
                  type="tel"
                  inputMode="numeric"
                  value={mobile}
                  onChange={handleMobileChange}
                  maxLength={10}
                  placeholder="Enter mobile number"
                  className="w-full h-[58px] pl-[62px] pr-14 rounded-2xl bg-zinc-50 border border-zinc-200 text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 placeholder:font-normal outline-none transition-all duration-200 hover:border-zinc-300 focus:bg-white focus:border-zinc-900 focus:ring-4 focus:ring-zinc-900/5"
                />

                <span
                  className={`absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-semibold ${
                    mobile.length === 10 ? "text-zinc-900" : "text-zinc-400"
                  }`}
                >
                  {mobile.length}/10
                </span>
              </div>
            </motion.section>

            <div className="my-6 h-px bg-zinc-200" />

            <motion.section
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              transition={{ delay: 0.15 }}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-5 h-5 rounded-full bg-zinc-900 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-[9px] font-black leading-none">
                    3
                  </span>
                </div>

                <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest whitespace-nowrap">
                  Route
                </p>
              </div>
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl overflow-visible">
                <div className="relative z-20">
                  <div className="flex items-center gap-3 px-4 py-3.5 focus-within:bg-white rounded-t-2xl transition-colors">
                    <div className="flex flex-col items-center flex-shrink-0">
                      <div className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-white shadow" />
                      <div className="w-px h-5 bg-zinc-300 mt-1" />
                    </div>
                    <input
                      placeholder="Pickup location"
                      className="flex-1 bg-transparent text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 outline-none"
                      onChange={(e) => {
                        setPickup(e.target.value);
                        searchAddress(e.target.value, setPickupSuggestions);
                      }}
                      value={pickup}
                    />
                    <motion.button
                      disabled={locating}
                      onClick={useCurrentLocation}
                      whileTap={{ scale: 0.88 }}
                      className="w-8 h-8 rounded-xl bg-zinc-200 hover:bg-zinc-300 transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer"
                    >
                      <LocateFixed
                        size={14}
                        className={`text-zinc-700 ${locating ? "animate-spin" : ""}`}
                      />
                    </motion.button>
                  </div>
                  <AnimatePresence>
                    {pickupSuggestions?.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.2 }}
                        className="absolute left-0 right-0 top-full mt-1 bg-white border border-zinc-200 rounded-2xl shadow-xl max-h-52 overflow-y-auto z-50"
                      >
                        {pickupSuggestions.map((p, i) => (
                          <motion.div
                            key={p.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: i * 0.03 }}
                            className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-zinc-50 transition-colors border-b border-zinc-100 last:border-0"
                            onClick={() => {
                              setPickup(suggestion(p));
                              setPickupCountry(p.country ?? "");
                              setPickupLat(p.lat);
                              setPickupLon(p.lng);
                              setPickupSuggestions([]);
                            }}
                          >
                            <MapPin
                              size={13}
                              className="text-zinc-400 flex-shrink-0"
                            />
                            <span className="text-sm text-zinc-800 font-medium truncate">
                              {suggestion(p)}
                            </span>
                            <ChevronRight
                              size={13}
                              className="text-zinc-300 flex-shrink-0 ml-auto"
                            />
                          </motion.div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <div className="my-6 h-px bg-zinc-200" />
                <div className="relative z-30">
                  <div className="flex items-center gap-3 px-4 py-3.5 focus-within:bg-white rounded-t-2xl transition-colors">
                    <div className="flex flex-col items-center flex-shrink-0">
                      <div className="w-3 h-3 rounded-full bg-zinc-900 border-2 border-white shadow" />
                      <div className="w-px h-5 bg-zinc-300 mt-1" />
                    </div>
                    <input
                      placeholder={
                        pickupCountry
                          ? "Drop location"
                          : "Select pickup location first"
                      }
                      className="flex-1 bg-transparent text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 outline-none"
                      onChange={(e) => {
                        setDrop(e.target.value);
                        searchAddress(
                          e.target.value,
                          setDropSuggestions,
                          pickupCountry,
                        );
                      }}
                      disabled={!pickupCountry}
                      value={drop}
                    />
                    <Navigation
                      size={14}
                      className="text-zinc-300 flex-shrink-0"
                    />
                  </div>
                  <AnimatePresence>
                    {dropSuggestions?.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.2 }}
                        className="absolute left-0 right-0 top-full mt-1 bg-white border border-zinc-200 rounded-2xl shadow-xl max-h-28 overflow-y-auto z-50"
                      >
                        {dropSuggestions.map((p, i) => (
                          <motion.div
                            key={p.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: i * 0.03 }}
                            className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-zinc-50 transition-colors border-b border-zinc-100 last:border-0"
                            onClick={() => {
                              setDrop(suggestion(p));
                              setDropCountry(p.country ?? "");
                              setDropLat(p.lat);
                              setDropLon(p.lng);
                              setDropSuggestions([]);
                            }}
                          >
                            <MapPin
                              size={13}
                              className="text-zinc-400 flex-shrink-0"
                            />
                            <span className="text-sm text-zinc-800 font-medium truncate">
                              {suggestion(p)}
                            </span>
                            <ChevronRight
                              size={13}
                              className="text-zinc-300 flex-shrink-0 ml-auto"
                            />
                          </motion.div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.section>
          </div>
        </div>
        <motion.div
          variants={stepVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.3 }}
          className="mt-6"
        >
          <motion.button
            type="button"
            whileTap={canContinue ? { scale: 0.98 } : {}}
            whileHover={canContinue ? { y: -2 } : {}}
            disabled={!canContinue}
            aria-disabled={!canContinue}
            className={`group relative w-full h-[58px] rounded-2xl border font-black text-sm tracking-wide flex items-center justify-center overflow-hidden transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-zinc-900/10 ${
              canContinue
                ? "bg-zinc-900 border-zinc-900 text-white shadow-[0_10px_30px_rgba(9,9,11,0.22)] hover:bg-black hover:shadow-[0_14px_36px_rgba(9,9,11,0.28)] cursor-pointer"
                : "bg-zinc-200 border-zinc-200 text-zinc-400 shadow-none cursor-not-allowed"
            }`}
            onClick={() => {
              router.push(
                `/search?pickup=${encodeURIComponent(pickup)}&drop=${encodeURIComponent(drop)}&vehicle=${vehicle}&mobile=${encodeURIComponent(mobile)}&pickuplat=${pickupLat}&pickuplon=${pickupLon}&droplat=${dropLat}&droplon=${dropLon}`,
              );
            }}
          >
            <span className="relative z-10">Continue</span>

            <span
              className={`absolute right-4 w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-200 ${
                canContinue
                  ? "bg-white/10 group-hover:bg-white/15 group-hover:translate-x-0.5"
                  : "bg-zinc-300/70"
              }`}
            >
              <ChevronRight
                size={16}
                strokeWidth={2.2}
                className={canContinue ? "text-white" : "text-zinc-400"}
              />
            </span>
          </motion.button>
        </motion.div>
      </motion.div>
    </div>
  );
}

export default Page;
