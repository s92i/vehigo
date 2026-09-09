import type { Metadata } from "next";
import PasswordRecovery from "@/features/auth/components/PasswordRecovery";

export const metadata: Metadata = {
  title: "Forgot password | Vehigo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ForgotPasswordPage() {
  return <PasswordRecovery mode="request" />;
}
