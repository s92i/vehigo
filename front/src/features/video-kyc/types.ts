export type VideoKycStatus =
  "not_required" | "pending" | "in_progress" | "approved" | "rejected";

export type VideoCallCredentials = {
  appId: string;
  expiresAt: number;
  roomId: string;
  token: string;
  userId: string;
  userName: string;
};

export type VideoKycSession = {
  call: VideoCallCredentials | null;
  partner: {
    email: string;
    id: string;
    name: string;
  };
  rejectionReason: string | null;
  requesterRole: "admin" | "partner";
  status: VideoKycStatus;
};
