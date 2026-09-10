"use client";

import { useAppDispatch } from "@/redux/store";
import { startPartnerOnboarding } from "@/redux/userSlice";
import axios from "axios";
import {
  Bike,
  Car,
  CircleDashed,
  CircleGauge,
  Package,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { getApiErrorMessage } from "../api-error";
import VehiclePhotoPicker from "@/features/partner/components/VehiclePhotoPicker";
import { saveVehiclePhoto } from "@/features/partner/vehicle-image";
import type {
  VehicleFormValues,
  VehicleSubmissionResponse,
} from "../types";
import {
  isVehicleModelValid,
  isVehicleNumberValid,
  normalizeVehicleNumber,
  type VehicleType,
} from "../validation";

const VEHICLES: Array<{
  description: string;
  icon: LucideIcon;
  id: VehicleType;
  label: string;
}> = [
  { id: "bike", label: "Bike", icon: Bike, description: "Two wheeler" },
  { id: "car", label: "Car", icon: Car, description: "Passenger vehicle" },
  {
    id: "auto",
    label: "Auto",
    icon: CircleGauge,
    description: "Three wheeler",
  },
  {
    id: "loading",
    label: "Loading",
    icon: Package,
    description: "Small goods",
  },
  { id: "truck", label: "Truck", icon: Truck, description: "Heavy goods" },
];

export default function VehicleForm({
  initialValues,
}: {
  initialValues: VehicleFormValues;
}) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { update: updateSession } = useSession();
  const [vehicleType, setVehicleType] = useState(initialValues.type);
  const [vehicleNumber, setVehicleNumber] = useState(initialValues.number);
  const [vehicleModel, setVehicleModel] = useState(initialValues.model);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);

  const numberValid = isVehicleNumberValid(vehicleNumber);
  const modelValid = isVehicleModelValid(vehicleModel);
  const canSubmit = Boolean(vehicleType) && numberValid && modelValid;

  useEffect(() => {
    router.prefetch("/partner/onboarding/documents");
  }, [router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) {
      setError("Check the vehicle details and try again.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const { data } = await axios.post<VehicleSubmissionResponse>(
        "/api/partner/onboarding/vehicle",
        {
          type: vehicleType,
          number: normalizeVehicleNumber(vehicleNumber),
          model: vehicleModel.trim(),
        },
      );

      dispatch(startPartnerOnboarding(data.partnerOnboardingSteps));
      await updateSession().catch(() => undefined);
      if (photo) {
        try { await saveVehiclePhoto(photo); }
        catch (cause) {
          setError(`Vehicle details saved. ${cause instanceof Error ? cause.message : "Photo upload failed. Please try again."}`);
          return;
        }
      }
      router.push("/partner/onboarding/documents");
    } catch (requestError: unknown) {
      setError(
        getApiErrorMessage(requestError, "Unable to save vehicle details."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <fieldset disabled={loading}>
        <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Vehicle type
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {VEHICLES.map((vehicle) => {
            const Icon = vehicle.icon;
            const active = vehicleType === vehicle.id;

            return (
              <motion.button
                key={vehicle.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setVehicleType(vehicle.id)}
                className={`rounded-2xl border p-3 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${
                  active
                    ? "border-black bg-black text-white"
                    : "border-slate-200 hover:border-slate-500"
                }`}
                aria-pressed={active}
              >
                <span
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full ${active ? "bg-white text-black" : "bg-slate-100 text-black"}`}
                >
                  <Icon size={19} aria-hidden="true" />
                </span>
                <span className="mt-2 block text-sm font-semibold">
                  {vehicle.label}
                </span>
                <span
                  className={`mt-0.5 block text-[11px] ${active ? "text-slate-300" : "text-slate-500"}`}
                >
                  {vehicle.description}
                </span>
              </motion.button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-7 space-y-5">
        <div>
          <label htmlFor="vehicle-number" className="text-sm font-semibold">
            Vehicle registration number
          </label>
          <input
            id="vehicle-number"
            name="vehicleNumber"
            value={vehicleNumber}
            onChange={(event) => setVehicleNumber(event.target.value.toUpperCase())}
            placeholder="MH12AB1234"
            maxLength={16}
            autoComplete="off"
            disabled={loading}
            className={`mt-2 w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:ring-2 focus:ring-black/10 ${
              vehicleNumber && !numberValid ? "border-red-400" : "border-slate-300"
            }`}
            aria-invalid={Boolean(vehicleNumber && !numberValid)}
            aria-describedby="vehicle-number-help"
          />
          <p
            id="vehicle-number-help"
            className={`mt-1.5 text-xs ${vehicleNumber && !numberValid ? "text-red-600" : "text-slate-500"}`}
          >
            Enter an Indian registration number; spaces and hyphens are allowed.
          </p>
        </div>

        <div>
          <label htmlFor="vehicle-model" className="text-sm font-semibold">
            Vehicle model
          </label>
          <input
            id="vehicle-model"
            name="vehicleModel"
            value={vehicleModel}
            onChange={(event) => setVehicleModel(event.target.value)}
            placeholder="Peugeot 207"
            minLength={2}
            maxLength={80}
            autoComplete="off"
            disabled={loading}
            className={`mt-2 w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:ring-2 focus:ring-black/10 ${
              vehicleModel && !modelValid ? "border-red-400" : "border-slate-300"
            }`}
            aria-invalid={Boolean(vehicleModel && !modelValid)}
          />
        </div>
      </div>

      <VehiclePhotoPicker imageUrl={initialValues.imageUrl} file={photo} onChange={setPhoto} disabled={loading} />

      {error && (
        <p className="mt-5 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <motion.button
        type="submit"
        whileHover={canSubmit && !loading ? { scale: 1.01 } : undefined}
        whileTap={canSubmit && !loading ? { scale: 0.99 } : undefined}
        disabled={!canSubmit || loading}
        className="mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? (
          <>
            <CircleDashed size={20} className="animate-spin" />
            Saving…
          </>
        ) : (
          "Save and continue"
        )}
      </motion.button>
    </form>
  );
}
