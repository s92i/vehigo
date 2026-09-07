import "server-only";

import { randomBytes } from "node:crypto";
import { RtcRole, RtcTokenBuilder } from "agora-token";

const TOKEN_LIFETIME_SECONDS = 10 * 60;
const AGORA_IDENTIFIER_PATTERN = /^[a-f0-9]{32}$/i;

export class AgoraConfigurationError extends Error {
  constructor() {
    super("Agora video verification is not configured correctly");
    this.name = "AgoraConfigurationError";
  }
}

const getAgoraConfig = () => {
  const appId = process.env.AGORA_APP_ID?.trim();
  const appCertificate = process.env.AGORA_APP_CERTIFICATE?.trim();

  if (
    !appId ||
    !appCertificate ||
    !AGORA_IDENTIFIER_PATTERN.test(appId) ||
    !AGORA_IDENTIFIER_PATTERN.test(appCertificate)
  ) {
    throw new AgoraConfigurationError();
  }

  return { appId, appCertificate };
};

export const createVideoKycRoomId = (partnerId: string) =>
  `vehigo-kyc-${partnerId}-${randomBytes(8).toString("hex")}`;

export const createAgoraToken = (roomId: string, userId: string) => {
  const { appId, appCertificate } = getAgoraConfig();
  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS;

  // AccessToken2 accepts lifetimes in seconds, not Unix expiration timestamps.
  // The string account must match the UID supplied to the browser's join call.
  const token = RtcTokenBuilder.buildTokenWithUserAccount(
    appId,
    appCertificate,
    roomId,
    userId,
    RtcRole.PUBLISHER,
    TOKEN_LIFETIME_SECONDS,
    TOKEN_LIFETIME_SECONDS,
  );

  if (!token) {
    throw new AgoraConfigurationError();
  }

  return { appId, expiresAt, token };
};
