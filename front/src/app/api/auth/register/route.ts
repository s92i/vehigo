import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { sendMail } from "@/lib/sendMail";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

interface RegisterBody {
  name?: unknown;
  email?: unknown;
  password?: unknown;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RegisterBody;

    if (
      typeof body.name !== "string" ||
      typeof body.email !== "string" ||
      typeof body.password !== "string"
    ) {
      return NextResponse.json(
        {
          message: "Name, email and password are required",
        },
        {
          status: 400,
        },
      );
    }

    const name = body.name.trim();
    const email = body.email.trim().toLowerCase();
    const password = body.password;

    if (!name || !email || !password) {
      return NextResponse.json(
        {
          message: "Name, email and password are required",
        },
        {
          status: 400,
        },
      );
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (password.length < 6) {
      return NextResponse.json(
        {
          message: "Password must be at least 6 characters",
        },
        {
          status: 400,
        },
      );
    }

    await connectDb();

    let user = await User.findOne({ email });

    if (user?.isEmailVerified) {
      return NextResponse.json(
        {
          message: "Email already exists",
        },
        {
          status: 409,
        },
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    if (user) {
      // A reset may verify the account while this registration request is
      // hashing its password. Never overwrite a completed recovery.
      user = await User.findOneAndUpdate(
        { _id: user._id, isEmailVerified: { $ne: true } },
        { $set: { name, password: hashedPassword, otp, otpExpiresAt } },
        { returnDocument: "after", runValidators: true },
      );
      if (!user) {
        return NextResponse.json({ message: "Email already exists" }, { status: 409 });
      }
    } else {
      user = await User.create({
        name,
        email,
        password: hashedPassword,
        otp,
        otpExpiresAt,
      });
    }

    await sendMail(
      email,
      "Your OTP for email verification",
      `<h2>Your email verification OTP is <strong>${otp}</strong></h2>`,
    );

    return NextResponse.json(
      {
        message: "Verification OTP sent successfully",
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
        },
      },
      {
        status: 201,
      },
    );
  } catch (error) {
    console.error("Register error:", error);

    const message =
      error instanceof Error ? error.message : "Unknown server error";

    return NextResponse.json(
      {
        message: "Registration failed",
        error: process.env.NODE_ENV === "development" ? message : undefined,
      },
      {
        status: 500,
      },
    );
  }
}
