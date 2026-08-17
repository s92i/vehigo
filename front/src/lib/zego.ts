import "server-only";

import {
  createCipheriv,
  randomBytes,
  randomInt,
} from "node:crypto";

const TOKEN_LIFETIME_SECONDS = 60 * 60 * 2;

const getZegoConfig = () => {
  const appIdValue =
    process.env.ZEGO_APP_ID ?? process.env.NEXT_PUBLIC_ZEGO_APP_ID;
  const serverSecret =
    process.env.ZEGO_SERVER_SECRET ??
    process.env.NEXT_PUBLIC_ZEGO_SERVER_SECRET;
  const appId = Number(appIdValue);

  if (!Number.isSafeInteger(appId) || appId <= 0 || !serverSecret) {
    throw new Error("ZEGOCLOUD is not configured");
  }

  if (Buffer.byteLength(serverSecret, "utf8") !== 32) {
    throw new Error("ZEGOCLOUD server secret must be 32 bytes");
  }

  return { appId, serverSecret };
};

export const createVideoKycRoomId = (partnerId: string) =>
  `vehigo-kyc-${partnerId}-${randomBytes(8).toString("hex")}`;

export const createZegoToken = (userId: string) => {
  const { appId, serverSecret } = getZegoConfig();
  const createdAt = Math.floor(Date.now() / 1000);
  const expiresAt = createdAt + TOKEN_LIFETIME_SECONDS;
  const payload = JSON.stringify({
    app_id: appId,
    user_id: userId,
    nonce: randomInt(0, 2_147_483_647),
    ctime: createdAt,
    expire: expiresAt,
  });
  const initializationVector = randomBytes(8).toString("hex");
  const cipher = createCipheriv(
    "aes-256-cbc",
    Buffer.from(serverSecret, "utf8"),
    Buffer.from(initializationVector, "utf8"),
  );
  const encryptedPayload = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]);
  const tokenBuffer = Buffer.alloc(28 + encryptedPayload.length);

  tokenBuffer.writeUInt32BE(0, 0);
  tokenBuffer.writeUInt32BE(expiresAt, 4);
  tokenBuffer.writeUInt16BE(initializationVector.length, 8);
  tokenBuffer.write(initializationVector, 10, "utf8");
  tokenBuffer.writeUInt16BE(encryptedPayload.length, 26);
  encryptedPayload.copy(tokenBuffer, 28);

  return {
    appId,
    expiresAt,
    token: `04${tokenBuffer.toString("base64")}`,
  };
};
