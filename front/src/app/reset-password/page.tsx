import type { Metadata } from "next";
import PasswordRecovery from "@/features/auth/components/PasswordRecovery";

export const metadata: Metadata = {
  title: "Reset password | Vehigo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return <PasswordRecovery mode="reset" />;
}
