import {
  onboardingErrorResponse,
  requireOnboardingUser,
} from "@/features/partner/onboarding/server/current-user";
import {
  isAccountHolderValid,
  isBankAccountValid,
  isMobileNumberValid,
  isSwiftBicValid,
  normalizeBankAccount,
  normalizeMobileNumber,
  normalizeSwiftBic,
} from "@/features/partner/onboarding/validation";
import PartnerBank from "@/models/partnerBank.model";
import { NextRequest } from "next/server";

type BankRequestBody = {
  accountHolder?: unknown;
  accountNumber?: unknown;
  mobileNumber?: unknown;
  swiftBic?: unknown;
};

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === 11000;

export async function POST(req: NextRequest) {
  try {
    const user = await requireOnboardingUser({
      allowedRoles: ["partner"],
      minimumCompletedStep: 2,
    });

    let body: BankRequestBody;

    try {
      body = (await req.json()) as BankRequestBody;
    } catch {
      return Response.json({ message: "Invalid request body" }, { status: 400 });
    }

    if (
      typeof body.accountHolder !== "string" ||
      typeof body.accountNumber !== "string" ||
      typeof body.swiftBic !== "string" ||
      typeof body.mobileNumber !== "string"
    ) {
      return Response.json(
        { message: "Complete all payout fields" },
        { status: 400 },
      );
    }

    if (!isAccountHolderValid(body.accountHolder)) {
      return Response.json(
        { message: "Account holder name must be 3 to 100 characters" },
        { status: 400 },
      );
    }

    if (!isBankAccountValid(body.accountNumber)) {
      return Response.json(
        { message: "Enter a valid account number or IBAN" },
        { status: 400 },
      );
    }

    if (!isSwiftBicValid(body.swiftBic)) {
      return Response.json(
        { message: "Enter a valid SWIFT/BIC" },
        { status: 400 },
      );
    }

    if (!isMobileNumberValid(body.mobileNumber)) {
      return Response.json(
        { message: "Enter a valid international mobile number" },
        { status: 400 },
      );
    }

    const partnerBank = await PartnerBank.findOneAndUpdate(
      { owner: user._id },
      {
        $set: {
          accountHolder: body.accountHolder.trim(),
          accountNumber: normalizeBankAccount(body.accountNumber),
          swiftBic: normalizeSwiftBic(body.swiftBic),
          status: "added",
        },
      },
      { new: true, runValidators: true, upsert: true },
    );

    user.mobileNumber = normalizeMobileNumber(body.mobileNumber);
    user.partnerOnboardingSteps = 3;
    user.partnerStatus = "pending";
    user.rejectionReason = undefined;
    user.videoKycStatus = "not_required";
    user.videoKycRoomId = undefined;
    user.videoKycRejectionReason = undefined;
    await user.save();

    return Response.json(
      {
        partnerBank,
        partnerOnboardingSteps: user.partnerOnboardingSteps,
        partnerStatus: user.partnerStatus,
        rejectionReason: null,
      },
      { status: 200 },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return Response.json(
        { message: "This payout account is already in use" },
        { status: 409 },
      );
    }

    return onboardingErrorResponse(error, "Unable to save payout details");
  }
}

export async function GET() {
  try {
    const user = await requireOnboardingUser({
      allowedRoles: ["partner"],
      minimumCompletedStep: 2,
    });
    const partnerBank = await PartnerBank.findOne({ owner: user._id })
      .select("accountHolder accountNumber swiftBic status")
      .lean();

    return Response.json(
      {
        mobileNumber: user.mobileNumber ?? "",
        partnerBank,
      },
      { status: 200 },
    );
  } catch (error) {
    return onboardingErrorResponse(error, "Unable to load payout details");
  }
}
