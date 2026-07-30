import User from "@/app/models/user.model";
import connectDb from "@/lib/db";

interface VerifyEmailBody {
  email?: unknown;
  otp?: unknown;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as VerifyEmailBody;

    if (typeof body.email !== "string" || typeof body.otp !== "string") {
      return Response.json(
        {
          message: "Email and OTP are required",
        },
        {
          status: 400,
        },
      );
    }

    const email = body.email.trim().toLowerCase();
    const otp = body.otp.trim();

    if (!email || !/^\d{6}$/.test(otp)) {
      return Response.json(
        {
          message: "A valid email and 6-digit OTP are required",
        },
        {
          status: 400,
        },
      );
    }

    await connectDb();
    const user = await User.findOne({ email });

    if (!user) {
      return Response.json(
        {
          message: "User not found",
        },
        {
          status: 400,
        },
      );
    }

    if (user.isEmailVerified) {
      return Response.json(
        {
          message: "Email is already verified",
        },
        {
          status: 400,
        },
      );
    }

    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      return Response.json(
        {
          message: "OTP has expired",
        },
        {
          status: 400,
        },
      );
    }

    if (!user.otp || user.otp !== otp) {
      return Response.json(
        {
          message: "Invalid OTP",
        },
        {
          status: 400,
        },
      );
    }

    user.isEmailVerified = true;
    user.otp = undefined;
    user.otpExpiresAt = undefined;

    await user.save();

    return Response.json(
      {
        message: "Email is verified",
      },
      {
        status: 200,
      },
    );
  } catch (error) {
    return Response.json(
      {
        message: "Email verification failed",
        error:
          process.env.NODE_ENV === "development"
            ? error instanceof Error
              ? error.message
              : "Unknown server error"
            : undefined,
      },
      {
        status: 500,
      },
    );
  }
}
