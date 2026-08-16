"use client";

import { useSession } from "next-auth/react";
import useCurrentUserSync from "@/features/auth/hooks/useCurrentUserSync";

function SessionUserSync() {
  const { status } = useSession();

  useCurrentUserSync(status === "authenticated");

  return null;
}

export default SessionUserSync;
