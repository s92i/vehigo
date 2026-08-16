import { auth } from "@/auth";
import connectDb from "@/lib/db";
import {
  deleteTigrisObjects,
  isTigrisObjectKey,
  uploadPartnerDocument,
  type PartnerDocumentType,
} from "@/lib/tigris";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_REQUEST_SIZE_BYTES = 31 * 1024 * 1024;

type SupportedDocumentType =
  | "application/pdf"
  | "image/heic"
  | "image/heif"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

const supportedDocumentTypes = new Set<SupportedDocumentType>([
  "application/pdf",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const startsWithBytes = (bytes: Uint8Array, signature: number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

const getVerifiedDocumentType = async (
  file: Blob,
): Promise<SupportedDocumentType | null> => {
  if (!supportedDocumentTypes.has(file.type as SupportedDocumentType)) {
    return null;
  }

  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  if (file.type === "application/pdf") {
    return startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])
      ? "application/pdf"
      : null;
  }

  if (file.type === "image/jpeg") {
    return startsWithBytes(bytes, [0xff, 0xd8, 0xff]) ? "image/jpeg" : null;
  }

  if (file.type === "image/png") {
    return startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      ? "image/png"
      : null;
  }

  if (file.type === "image/webp") {
    return startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      startsWithBytes(bytes.slice(8), [0x57, 0x45, 0x42, 0x50])
      ? "image/webp"
      : null;
  }

  const isoBaseMediaType = String.fromCharCode(...bytes.slice(4, 12));
  const isHeifFamily = /^ftyp(?:heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(
    isoBaseMediaType,
  );

  return isHeifFamily ? (file.type as SupportedDocumentType) : null;
};

const removeObjectsWithoutFailingRequest = async (objectKeys: string[]) => {
  try {
    await deleteTigrisObjects(objectKeys);
  } catch (error) {
    console.error("Unable to clean up Tigris document objects", error);
  }
};

export async function POST(req: NextRequest) {
  try {
    await connectDb();

    const contentLength = Number(req.headers.get("content-length"));

    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE_BYTES) {
      return Response.json(
        { message: "The combined upload must be 31 MB or smaller" },
        { status: 413 },
      );
    }

    const session = await auth();
    if (!session || !session.user?.email) {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const user = await User.findOne({ email: session.user.email });
    if (!user || user.role !== "partner") {
      return Response.json({ message: "Partner account required" }, { status: 403 });
    }

    const formdata = await req.formData();
    const govId = formdata.get("govId");
    const license = formdata.get("license");
    const registrationCert = formdata.get("registrationCert");

    if (
      !(govId instanceof Blob) ||
      !(license instanceof Blob) ||
      !(registrationCert instanceof Blob) ||
      !govId.size ||
      !license.size ||
      !registrationCert.size
    ) {
      return Response.json(
        { message: "All documents are required" },
        { status: 400 },
      );
    }

    const verifiedTypes = await Promise.all([
      getVerifiedDocumentType(govId),
      getVerifiedDocumentType(license),
      getVerifiedDocumentType(registrationCert),
    ]);

    if (verifiedTypes.some((contentType) => contentType === null)) {
      return Response.json(
        { message: "Only valid PDF, JPEG, PNG, WebP, HEIC, and HEIF files are supported" },
        { status: 400 },
      );
    }

    const documents: Array<{
      documentType: PartnerDocumentType;
      file: Blob;
    }> = [
      { documentType: "government-id", file: govId },
      { documentType: "driving-license", file: license },
      {
        documentType: "registration-certificate",
        file: registrationCert,
      },
    ];

    const oversizedDocument = documents.find(
      ({ file }) => file.size > MAX_DOCUMENT_SIZE_BYTES,
    );

    if (oversizedDocument) {
      return Response.json(
        { message: "Each document must be 10 MB or smaller" },
        { status: 413 },
      );
    }

    let uploadedKeys: string[] = [];
    let documentsUpdated = false;

    try {
      const uploadResults = await Promise.allSettled(
        documents.map(({ documentType, file }) =>
          uploadPartnerDocument({
            documentType,
            file,
            ownerId: String(user._id),
          }),
        ),
      );

      uploadedKeys = uploadResults.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );

      const failedUpload = uploadResults.find(
        (result) => result.status === "rejected",
      );

      if (failedUpload?.status === "rejected") {
        throw failedUpload.reason;
      }

      const updatePayload = {
        govId: uploadedKeys[0],
        license: uploadedKeys[1],
        registrationCert: uploadedKeys[2],
        status: "pending" as const,
      };

      const partnerDocs = await PartnerDocs.findOneAndUpdate(
        { owner: user._id },
        {
          $set: updatePayload,
          $unset: { rejectionReason: 1 },
        },
        { upsert: true, new: false },
      );
      documentsUpdated = true;

      const previousKeys = partnerDocs
        ? [partnerDocs.govId, partnerDocs.license, partnerDocs.registrationCert]
            .filter(isTigrisObjectKey)
            .filter((key) => !uploadedKeys.includes(key))
        : [];

      await removeObjectsWithoutFailingRequest(previousKeys);

      await User.updateOne(
        { _id: user._id, partnerOnboardingSteps: { $lt: 2 } },
        { $set: { partnerOnboardingSteps: 2 } },
      );

      const storedPartnerDocs = await PartnerDocs.findOne({ owner: user._id });

      return Response.json(storedPartnerDocs, { status: 201 });
    } catch (error) {
      if (!documentsUpdated) {
        await removeObjectsWithoutFailingRequest(uploadedKeys);
      }

      throw error;
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected upload error";

    return Response.json(
      { message: `Document upload failed: ${message}` },
      { status: 500 },
    );
  }
}
