import { auth } from "@/auth";
import type { VehicleReviewResponse } from "@/features/admin/vehicle-review/types";
import connectDb from "@/lib/db";
import { isTigrisObjectKey } from "@/lib/tigris";
import PartnerDocs from "@/models/partnerDocs.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.email || session.user.role !== "admin") {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    const partnerId = (await context.params).id;

    if (!isValidObjectId(partnerId)) {
      return Response.json({ message: "Invalid partner id" }, { status: 400 });
    }

    await connectDb();

    const [partner, vehicle, documents] = await Promise.all([
      User.findOne({ _id: partnerId, role: "partner" })
        .select(
          "name email partnerStatus videoKycStatus partnerOnboardingSteps",
        )
        .lean(),
      Vehicle.findOne({ owner: partnerId })
        .select(
          "type model number status rejectionReason baseFare pricePerKm waitingCharge pricingCurrency pricingConfiguredAt",
        )
        .lean(),
      PartnerDocs.findOne({ owner: partnerId })
        .select("registrationCert")
        .lean(),
    ]);

    if (!partner || partner.partnerStatus !== "approved") {
      return Response.json({ message: "Partner not found" }, { status: 404 });
    }

    if (
      !vehicle ||
      typeof vehicle.baseFare !== "number" ||
      typeof vehicle.pricePerKm !== "number" ||
      typeof vehicle.waitingCharge !== "number"
    ) {
      return Response.json(
        { message: "Vehicle pricing has not been submitted" },
        { status: 409 },
      );
    }

    const registrationCertificate = isTigrisObjectKey(
      documents?.registrationCert,
    )
      ? {
          kind: documents.registrationCert.toLowerCase().endsWith(".pdf")
            ? ("pdf" as const)
            : ("image" as const),
          url: `/api/admin/reviews/partner/${encodeURIComponent(partnerId)}/documents/registrationCert`,
        }
      : null;

    const response: VehicleReviewResponse = {
      partner: {
        email: partner.email,
        name: partner.name,
      },
      registrationCertificate,
      vehicle: {
        model: vehicle.model,
        number: vehicle.number,
        pricing: {
          baseFare: vehicle.baseFare,
          configuredAt: vehicle.pricingConfiguredAt?.toISOString() ?? null,
          currency: vehicle.pricingCurrency ?? "USD",
          pricePerKm: vehicle.pricePerKm,
          waitingCharge: vehicle.waitingCharge,
        },
        rejectionReason: vehicle.rejectionReason ?? null,
        status: vehicle.status,
        type: vehicle.type,
      },
    };

    return Response.json(response, {
      headers: { "Cache-Control": "private, no-store" },
      status: 200,
    });
  } catch (error) {
    console.error("Unable to load vehicle review", error);

    return Response.json(
      { message: "Unable to load vehicle review" },
      { status: 500 },
    );
  }
}
