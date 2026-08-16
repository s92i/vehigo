"use client";

import { useState } from "react";
import AuthModal from "@/features/auth/components/AuthModal";
import HeroSection from "./HeroSection";
import VehicleSlider from "./VehicleSlider";

const PublicHome = () => {
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <>
      <HeroSection onAuthRequired={() => setAuthOpen(true)} />
      <VehicleSlider />
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
};

export default PublicHome;
