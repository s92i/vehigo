import { auth } from "@/auth";
import connectDb from "@/lib/db";
import { isTigrisObjectKey } from "@/lib/tigris";
import PartnerBank from "@/models/partnerBank.model";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { NextRequest } from "next/server";

export type PartnerReviewResponse = {
  partner: {
    email: string;
    name: string;
    partnerStatus: "pending" | "approved" | "rejected";
    rejectionReason: string | null;
  };
  vehicle: {
    model: string;
    number: string;
    type: "bike" | "car" | "loading" | "truck" | "auto";
  } | null;
  bank: {
    accountHolder: string;
    accountNumber: string;
    swiftBic: string;
    status: "not_added" | "added" | "verified";
  } | null;
  documents: {
    govId: ReviewDocument | null;
    license: ReviewDocument | null;
    registrationCert: ReviewDocument | null;
  } | null;
};

export type ReviewDocument = {
  kind: "image" | "pdf";
  url: string;
};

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
    return Response.json(
      {
        message: `partner get error ${error}`,
      },
      { status: 400 },
    );
  }
}
