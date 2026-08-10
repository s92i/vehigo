import { auth } from "@/auth";
import connectDb from "@/lib/db";
import PartnerBank from "@/models/partnerBank.model";
import User from "@/models/user.model";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  try {
    await connectDb();

    const session = await auth();
    if (!session || !session.user?.email) {
      return Response.json({ message: "Unauthorized" }, { status: 400 });
    }

    const user = await User.findOne({ email: session.user.email });
    if (!user) {
      return Response.json({ message: "User not found" }, { status: 400 });
    }

    const { accountHolder, accountNumber, swiftBic, mobileNumber } =
      await req.json();
    if (!accountHolder || !accountNumber || !swiftBic || !mobileNumber) {
      return Response.json(
        { message: "Please fill the required fields" },
        { status: 400 },
      );
    }

    const partnerBank = await PartnerBank.findOneAndUpdate(
      { owner: user._id },
      { accountHolder, accountNumber, swiftBic, status: "added" },
      { upsert: true, new: true },
    );

    user.mobileNumber = mobileNumber;
    if (user.partnerOnBoardingSteps < 3) {
      user.partnerOnBoardingSteps = 3;
    }

    await user.save();

    return Response.json(partnerBank, { status: 201 });
  } catch (error) {
    return Response.json(
      { message: `partner bank error ${error}` },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    await connectDb();

    const session = await auth();
    if (!session || !session.user?.email) {
      return Response.json({ message: "Unauthorized" }, { status: 400 });
    }

    const user = await User.findOne({ email: session.user.email });
    if (!user) {
      return Response.json({ message: "User not found" }, { status: 400 });
    }

    const partnerBank = await PartnerBank.findOne({ owner: user._id });
    if (partnerBank) {
      return Response.json(
        { mobileNumber: user.mobileNumber, partnerBank },
        { status: 201 },
      );
    } else {
      return null;
    }
  } catch (error) {
    return Response.json(
      { message: `get partner bank error ${error}` },
      { status: 500 },
    );
  }
}
