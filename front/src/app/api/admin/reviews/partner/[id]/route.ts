import { auth } from "@/auth";
import type { PartnerReviewResponse } from "@/features/admin/partner-review/types";
import connectDb from "@/lib/db";
import { isTigrisObjectKey } from "@/lib/tigris";
import PartnerBank from "@/models/partnerBank.model";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

const getDocumentPath = (
  partnerId: string,
  documentType: "govId" | "license" | "registrationCert",
  reference: unknown,
) =>
  isTigrisObjectKey(reference)
    ? {
        kind: reference.toLowerCase().endsWith(".pdf")
          ? ("pdf" as const)
          : ("image" as const),
        url: `/api/admin/reviews/partner/${encodeURIComponent(partnerId)}/documents/${documentType}`,
      }
    : null;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session || !session.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    await connectDb();
    const partnerId = (await context.params).id;

    if (!isValidObjectId(partnerId)) {
      return Response.json({ message: "Invalid partner id" }, { status: 400 });
    }

    const partner = await User.findById(partnerId)
      .select("name email partnerStatus rejectionReason role")
      .lean();

    if (!partner || partner.role !== "partner") {
      return Response.json({ message: "partner not found" }, { status: 400 });
    }

    const [vehicle, documents, bank] = await Promise.all([
      Vehicle.findOne({ owner: partnerId }).select("type model number").lean(),
      PartnerDocs.findOne({ owner: partnerId })
        .select("govId license registrationCert")
        .lean(),
      PartnerBank.findOne({ owner: partnerId })
        .select("accountHolder accountNumber swiftBic status")
        .lean(),
    ]);

    let signedDocuments: PartnerReviewResponse["documents"] = null;

    if (documents) {
      signedDocuments = {
        govId: getDocumentPath(partnerId, "govId", documents.govId),
        license: getDocumentPath(partnerId, "license", documents.license),
        registrationCert: getDocumentPath(
          partnerId,
          "registrationCert",
          documents.registrationCert,
        ),
      };
    }

    const response: PartnerReviewResponse = {
      partner: {
        email: partner.email,
        name: partner.name,
        partnerStatus: partner.partnerStatus,
        rejectionReason: partner.rejectionReason ?? null,
      },
      vehicle: vehicle
        ? {
            model: vehicle.model,
            number: vehicle.number,
            type: vehicle.type,
          }
        : null,
      bank: bank
        ? {
            accountHolder: bank.accountHolder,
            accountNumber: bank.accountNumber,
            swiftBic: bank.swiftBic,
            status: bank.status,
          }
        : null,
      documents: signedDocuments,
    };

    return Response.json(response, {
      headers: { "Cache-Control": "private, no-store" },
      status: 200,
    });
  } catch (error) {
    console.error("Unable to load partner review", error);

    return Response.json(
      { message: "Unable to load partner review" },
      { status: 500 },
    );
  }
}
