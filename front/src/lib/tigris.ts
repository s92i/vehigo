import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";

const PARTNER_DOCUMENT_PREFIX = "partner-documents/";
const VEHICLE_IMAGE_KEY_PATTERN = /^vehicle-images\/[a-zA-Z0-9_-]+\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;
const DEFAULT_TIGRIS_ENDPOINT = "https://t3.storage.dev";
const TIGRIS_OBJECT_KEY_PATTERN =
  /^partner-documents\/[a-zA-Z0-9_-]+\/(?:government-id|driving-license|registration-certificate)\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:heic|heif|jpg|pdf|png|webp)$/;

export type PartnerDocumentType =
  | "government-id"
  | "driving-license"
  | "registration-certificate";

let client: S3Client | null = null;

const requiredEnvironmentVariable = (name: string) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is required for Tigris storage`);
  }

  return value;
};

const getTigrisClient = () => {
  if (!client) {
    client = new S3Client({
      credentials: {
        accessKeyId: requiredEnvironmentVariable("AWS_ACCESS_KEY_ID"),
        secretAccessKey: requiredEnvironmentVariable("AWS_SECRET_ACCESS_KEY"),
      },
      endpoint:
        process.env.AWS_ENDPOINT_URL_S3?.trim() || DEFAULT_TIGRIS_ENDPOINT,
      forcePathStyle: false,
      region: process.env.AWS_REGION?.trim() || "auto",
    });
  }

  return client;
};

const getBucketName = () =>
  requiredEnvironmentVariable("TIGRIS_BUCKET_NAME");

const getContentType = (file: Blob) => {
  if (!file.type) {
    throw new Error("The selected file does not have a content type");
  }

  return file.type;
};

const extensionByContentType: Record<string, string> = {
  "application/pdf": "pdf",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const getSafeExtension = (contentType: string) => {
  const knownExtension = extensionByContentType[contentType];

  if (knownExtension) {
    return knownExtension;
  }

  throw new Error("Unsupported partner document type");
};

export const isTigrisObjectKey = (value: unknown): value is string =>
  typeof value === "string" && TIGRIS_OBJECT_KEY_PATTERN.test(value);

export const uploadPartnerDocument = async ({
  contentType,
  documentType,
  file,
  ownerId,
}: {
  contentType?: string;
  documentType: PartnerDocumentType;
  file: Blob;
  ownerId: string;
}) => {
  if (!file.size) {
    throw new Error("The selected file is empty");
  }

  const safeOwnerId = ownerId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const verifiedContentType = contentType ?? getContentType(file);
  const extension = getSafeExtension(verifiedContentType);
  const objectKey = `${PARTNER_DOCUMENT_PREFIX}${safeOwnerId}/${documentType}/${randomUUID()}.${extension}`;
  const body = Buffer.from(await file.arrayBuffer());

  await getTigrisClient().send(
    new PutObjectCommand({
      Body: body,
      Bucket: getBucketName(),
      CacheControl: "private, no-store",
      ContentDisposition: `inline; filename="${documentType}.${extension}"`,
      ContentLength: body.length,
      ContentType: verifiedContentType,
      Key: objectKey,
    }),
  );

  return objectKey;
};

export const getTigrisObject = async (
  objectKey: string,
  range?: string | null,
) => {
  if (!isTigrisObjectKey(objectKey)) {
    throw new Error("Invalid Tigris object reference");
  }

  return getTigrisClient().send(
    new GetObjectCommand({
      Bucket: getBucketName(),
      Key: objectKey,
      Range: range || undefined,
    }),
  );
};

export const deleteTigrisObjects = async (objectKeys: string[]) => {
  const uniqueKeys = [...new Set(objectKeys.filter(isTigrisObjectKey))];

  await Promise.all(
    uniqueKeys.map((objectKey) =>
      getTigrisClient().send(
        new DeleteObjectCommand({
          Bucket: getBucketName(),
          Key: objectKey,
        }),
      ),
    ),
  );
};

export const isVehicleImageKey = (value: unknown): value is string =>
  typeof value === "string" && VEHICLE_IMAGE_KEY_PATTERN.test(value);

export async function uploadVehicleImage(file: Blob, ownerId: string, contentType: string) {
  const key = `vehicle-images/${ownerId.replace(/[^a-zA-Z0-9_-]/g, "_")}/${randomUUID()}.${getSafeExtension(contentType)}`;
  const body = Buffer.from(await file.arrayBuffer());
  await getTigrisClient().send(new PutObjectCommand({
    Bucket: getBucketName(), Key: key, Body: body, ContentLength: body.length,
    ContentType: contentType, CacheControl: "private, max-age=300",
  }));
  return key;
}

export async function getVehicleImage(key: string) {
  if (!isVehicleImageKey(key)) throw new Error("Invalid vehicle image reference");
  return getTigrisClient().send(new GetObjectCommand({ Bucket: getBucketName(), Key: key }));
}

export async function deleteVehicleImage(key: string) {
  if (!isVehicleImageKey(key)) return;
  await getTigrisClient().send(new DeleteObjectCommand({ Bucket: getBucketName(), Key: key }));
}
