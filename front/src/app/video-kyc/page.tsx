import { auth } from "@/auth";
import VideoKycExperience from "@/features/video-kyc/components/VideoKycExperience";
import { redirect } from "next/navigation";

export default async function VideoKycPage({
  searchParams,
}: {
  searchParams: Promise<{ partnerId?: string | string[] }>;
}) {
  const session = await auth();
  const role = session?.user?.role;

  if (role !== "admin" && role !== "partner") {
    redirect("/");
  }

  const requestedPartnerId = (await searchParams).partnerId;
  const partnerId =
    typeof requestedPartnerId === "string" ? requestedPartnerId : undefined;

  if (role === "admin" && !partnerId) {
    redirect("/");
  }

  return <VideoKycExperience key={partnerId ?? "self"} partnerId={partnerId} />;
}
