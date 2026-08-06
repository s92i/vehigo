import { auth } from "@/auth";
import uploadOnCloudinary from "@/lib/cloudinary";
import connectDb from "@/lib/db";
import PartnerDocs from "@/models/partnerDocs.model";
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

    const formdata = await req.formData();
    const govId = formdata.get("govId") as Blob | null;
    const license = formdata.get("license") as Blob | null;
    const registrationCert = formdata.get("registrationCert") as Blob | null;

    if (!govId || !license || !registrationCert) {
      return Response.json(
        { message: "All documents are required" },
        { status: 400 },
      );
    }

    const updatePayload: {
      status: "pending";
      govId?: string;
      license?: string;
      registrationCert?: string;
    } = {
      status: "pending",
    };

    if (govId) {
      const url = await uploadOnCloudinary(govId);
      if (!url) {
        return Response.json(
          { message: "Gov ID upload failed" },
          { status: 500 },
        );
      }
      updatePayload.govId = url;
    }

    if (license) {
      const url = await uploadOnCloudinary(license);
      if (!url) {
        return Response.json(
          { message: "License upload failed" },
          { status: 500 },
        );
      }
      updatePayload.license = url;
    }

    if (registrationCert) {
      const url = await uploadOnCloudinary(registrationCert);
      if (!url) {
        return Response.json(
          { message: "Registration upload failed" },
          { status: 500 },
        );
      }
      updatePayload.registrationCert = url;
    }

    const partnerDocs = await PartnerDocs.findOneAndUpdate(
      { owner: user._id },
      { $set: updatePayload },
      { upsert: true, new: true },
    );

    if (user.partnerOnBoardingSteps < 2) {
      user.partnerOnBoardingSteps = 2;
    }

    await user.save();

    return Response.json(partnerDocs, { status: 201 });
  } catch (error) {
    return Response.json(
      { message: `partner docs error ${error}` },
      { status: 500 },
    );
  }
}

/*export async function GET(req: NextRequest) {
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

    const formdata = await req.formData();
    const govId = formdata.get("govId") as Blob | null;
    const license = formdata.get("license") as Blob | null;
    const registrationCert = formdata.get("registrationCert") as Blob | null;

    if (!govId || !license || !registrationCert) {
      return Response.json(
        { message: "All documents are required" },
        { status: 400 },
      );
    }

    const updatePayload: any = {
      status: "pending",
    };

    if (govId) {
      const url = await uploadOnCloudinary(govId);
      if (!url) {
        return Response.json(
          { message: "Gov ID upload failed" },
          { status: 500 },
        );
      }
      updatePayload.govId = url;
    }

    if (license) {
      const url = await uploadOnCloudinary(license);
      if (!url) {
        return Response.json(
          { message: "License upload failed" },
          { status: 500 },
        );
      }
      updatePayload.license = url;
    }

    if (registrationCert) {
      const url = await uploadOnCloudinary(registrationCert);
      if (!url) {
        return Response.json(
          { message: "Registration upload failed" },
          { status: 500 },
        );
      }
      updatePayload.registrationCert = url;
    }

    const partnerDocs = await PartnerDocs.findOneAndUpdate(
      { owner: user._id },
      { $set: updatePayload },
      { upsert: true, new: true },
    );

    if (user.partnerOnBoardingSteps < 2) {
      user.partnerOnBoardingSteps = 2;
    }

    await user.save();

    return Response.json(partnerDocs, { status: 201 });
  } catch (error) {
    return Response.json(
      { message: `partner docs error ${error}` },
      { status: 201 },
    );
  }
}
*/
