import {
  onboardingErrorResponse,
  requireOnboardingUser,
} from "@/features/partner/onboarding/server/current-user";
import type { PartnerDocumentField } from "@/features/partner/onboarding/types";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  type AcceptedDocumentType,
} from "@/features/partner/onboarding/validation";
import {
  deleteTigrisObjects,
  isTigrisObjectKey,
  uploadPartnerDocument,
  type PartnerDocumentType,
} from "@/lib/tigris";
import PartnerDocs from "@/models/partnerDocs.model";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

const MAX_REQUEST_SIZE_BYTES = 31 * 1024 * 1024;

const DOCUMENT_FIELDS: Array<{
  field: PartnerDocumentField;
  storageType: PartnerDocumentType;
}> = [
  { field: "govId", storageType: "government-id" },
  { field: "license", storageType: "driving-license" },
  {
    field: "registrationCert",
    storageType: "registration-certificate",
  },
];

const startsWithBytes = (bytes: Uint8Array, signature: number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

const getVerifiedDocumentType = async (
  file: Blob,
): Promise<AcceptedDocumentType | null> => {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "application/pdf";
  }

  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }

  if (
    startsWithBytes(bytes, [
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])
  ) {
    return "image/png";
  }

  if (
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWithBytes(bytes.slice(8), [0x57, 0x45, 0x42, 0x50])
  ) {
    return "image/webp";
  }

  const isoBaseMediaType = String.fromCharCode(...bytes.slice(4, 12));

  if (/^ftyp(?:heic|heix|hevc|hevx|heim|heis)$/.test(isoBaseMediaType)) {
    return "image/heic";
  }

  if (/^ftyp(?:mif1|msf1)$/.test(isoBaseMediaType)) {
    return "image/heif";
  }

  return null;
};

const removeObjectsWithoutFailingRequest = async (objectKeys: string[]) => {
  try {
    await deleteTigrisObjects(objectKeys);
  } catch (error) {
    console.error("Unable to clean up partner document objects", error);
  }
};

export async function POST(req: NextRequest) {
  const uploadedKeys: string[] = [];
  let documentsUpdated = false;

  try {
    const contentLength = Number(req.headers.get("content-length"));

    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE_BYTES) {
      return Response.json(
        { message: "The combined upload must be 31 MB or smaller" },
        { status: 413 },
      );
    }

    const user = await requireOnboardingUser({
      allowedRoles: ["partner"],
      minimumCompletedStep: 1,
    });
    const existingDocuments = await PartnerDocs.findOne({ owner: user._id });
    const formData = await req.formData();
    const uploads: Array<{
      contentType: AcceptedDocumentType;
      field: PartnerDocumentField;
      file: Blob;
      storageType: PartnerDocumentType;
    }> = [];

    for (const document of DOCUMENT_FIELDS) {
      const value = formData.get(document.field);

      if (value === null) {
        continue;
      }

      if (!(value instanceof Blob) || !value.size) {
        return Response.json(
          { message: `The ${document.field} document is invalid` },
          { status: 400 },
        );
      }

      if (value.size > MAX_DOCUMENT_SIZE_BYTES) {
        return Response.json(
          { message: "Each document must be 10 MB or smaller" },
          { status: 413 },
        );
      }

      const contentType = await getVerifiedDocumentType(value);

      if (!contentType) {
        return Response.json(
          {
            message:
              "Only valid PDF, JPEG, PNG, WebP, HEIC, and HEIF files are supported",
          },
          { status: 400 },
        );
      }

      uploads.push({
        contentType,
        field: document.field,
        file: value,
        storageType: document.storageType,
      });
    }

    const missingDocument = DOCUMENT_FIELDS.find(
      ({ field }) =>
        !uploads.some((upload) => upload.field === field) &&
        !isTigrisObjectKey(existingDocuments?.[field]),
    );

    if (missingDocument) {
      return Response.json(
        { message: "Add all three required documents before continuing" },
        { status: 400 },
      );
    }

    if (!uploads.length) {
      if (user.partnerOnboardingSteps < 2) {
        user.partnerOnboardingSteps = 2;
        await user.save();
      }

      return Response.json(
        {
          documents: {
            govId: true,
            license: true,
            registrationCert: true,
          },
          partnerOnboardingSteps: user.partnerOnboardingSteps,
        },
        { status: 200 },
      );
    }

    const uploadResults = await Promise.allSettled(
      uploads.map((upload) =>
        uploadPartnerDocument({
          contentType: upload.contentType,
          documentType: upload.storageType,
          file: upload.file,
          ownerId: String(user._id),
        }),
      ),
    );

    const uploadedDocuments: Array<{
      field: PartnerDocumentField;
      key: string;
    }> = [];

    uploadResults.forEach((result, index) => {
      if (result.status === "fulfilled") {
        uploadedKeys.push(result.value);
        uploadedDocuments.push({
          field: uploads[index].field,
          key: result.value,
        });
      }
    });

    const failedUpload = uploadResults.find(
      (result) => result.status === "rejected",
    );

    if (failedUpload?.status === "rejected") {
      throw failedUpload.reason;
    }

    const updatedFields = Object.fromEntries(
      uploadedDocuments.map(({ field, key }) => [field, key]),
    );
    const previousKeys = uploadedDocuments.flatMap(({ field }) => {
      const previousKey = existingDocuments?.[field];
      return isTigrisObjectKey(previousKey) ? [previousKey] : [];
    });

    await PartnerDocs.findOneAndUpdate(
      { owner: user._id },
      {
        $set: { ...updatedFields, status: "pending" },
        $unset: { rejectionReason: 1 },
      },
      { new: true, runValidators: true, upsert: true },
    );
    documentsUpdated = true;

    user.partnerOnboardingSteps = 2;
    user.partnerStatus = "pending";
    user.rejectionReason = undefined;
    user.videoKycStatus = "not_required";
    user.videoKycRoomId = undefined;
    user.videoKycRejectionReason = undefined;
    await user.save();

    await removeObjectsWithoutFailingRequest(previousKeys);

    const storedDocuments = await PartnerDocs.findOne({ owner: user._id })
      .select("govId license registrationCert")
      .lean();

    return Response.json(
      {
        documents: {
          govId: isTigrisObjectKey(storedDocuments?.govId),
          license: isTigrisObjectKey(storedDocuments?.license),
          registrationCert: isTigrisObjectKey(
            storedDocuments?.registrationCert,
          ),
        },
        partnerOnboardingSteps: user.partnerOnboardingSteps,
      },
      { status: existingDocuments ? 200 : 201 },
    );
  } catch (error) {
    if (!documentsUpdated) {
      await removeObjectsWithoutFailingRequest(uploadedKeys);
    }

    return onboardingErrorResponse(error, "Unable to upload partner documents");
  }
}
