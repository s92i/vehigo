import { auth } from "@/auth";
import connectDb from "@/lib/db";
import { getTigrisObject, isTigrisObjectKey } from "@/lib/tigris";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

const documentFields = {
  govId: "govId",
  license: "license",
  registrationCert: "registrationCert",
} as const;

type DocumentType = keyof typeof documentFields;

const isDocumentType = (value: string): value is DocumentType =>
  Object.hasOwn(documentFields, value);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ documentType: string; id: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { documentType, id: partnerId } = await context.params;

    if (!isDocumentType(documentType)) {
      return Response.json({ message: "Document not found" }, { status: 404 });
    }

    await connectDb();

    const partner = await User.exists({ _id: partnerId, role: "partner" });

    if (!partner) {
      return Response.json({ message: "Partner not found" }, { status: 404 });
    }

    const documents = await PartnerDocs.findOne({ owner: partnerId })
      .select(documentFields[documentType])
      .lean();
    const objectKey = documents?.[documentFields[documentType]];

    if (!isTigrisObjectKey(objectKey)) {
      return Response.json({ message: "Document not found" }, { status: 404 });
    }

    const object = await getTigrisObject(objectKey, req.headers.get("range"));

    if (!object.Body) {
      return Response.json({ message: "Document not found" }, { status: 404 });
    }

    const headers = new Headers({
      "Accept-Ranges": object.AcceptRanges ?? "bytes",
      "Cache-Control": "private, no-store",
      "Content-Disposition": object.ContentDisposition ?? "inline",
      "Content-Type": object.ContentType ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });

    if (object.ContentLength !== undefined) {
      headers.set("Content-Length", String(object.ContentLength));
    }

    if (object.ContentRange) {
      headers.set("Content-Range", object.ContentRange);
    }

    if (object.ETag) {
      headers.set("ETag", object.ETag);
    }

    return new Response(object.Body.transformToWebStream(), {
      headers,
      status: object.ContentRange ? 206 : 200,
    });
  } catch (error) {
    const status =
      error &&
      typeof error === "object" &&
      "$metadata" in error &&
      (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode === 416
        ? 416
        : 500;

    return Response.json(
      { message: status === 416 ? "Invalid document range" : "Unable to load document" },
      { status },
    );
  }
}
