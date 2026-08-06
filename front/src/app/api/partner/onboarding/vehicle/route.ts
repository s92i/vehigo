import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { NextRequest } from "next/server";

const VEHICLE_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,2}[0-9]{4}$/;
export async function POST(req: Request) {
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

    const { type, number, model } = await req.json();
    if (!type || !number || !model) {
      return Response.json(
        { message: "Missing required details" },
        { status: 400 },
      );
    }

    if (!VEHICLE_REGEX.test(number)) {
      return Response.json(
        { message: "Invalid vehicle number format" },
        { status: 400 },
      );
    }

    const vehicleNumber = number.toUpperCase();

    const duplicate = await Vehicle.findOne({ number: vehicleNumber });
    if (duplicate) {
      return Response.json(
        { message: "Vehicle already registered" },
        { status: 400 },
      );
    }

    let vehicle = await Vehicle.findOne({ owner: user._id });
    if (vehicle) {
      vehicle.type = type;
      vehicle.number = vehicleNumber;
      vehicle.model = model;
      vehicle.status = "pending";
      await vehicle.save();

      return Response.json(vehicle, { status: 200 });
    }
    vehicle = await Vehicle.create({
      owner: user._id,
      type,
      number: vehicleNumber,
      model,
    });

    if (user.partnerOnboardingSteps < 1) {
      user.partnerOnboardingSteps = 1;
    }

    user.role = "partner";
    await user.save();

    return Response.json(vehicle, { status: 201 });
  } catch (error) {
    console.log(error);
    return Response.json(
      { message: `vehicle error ${error}` },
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

    let vehicle = await Vehicle.findOne({ owner: user._id });
    if (vehicle) {
      return Response.json(vehicle, { status: 200 });
    } else {
      return null;
    }
  } catch (error) {
    return Response.json(
      { message: `get vehicle error ${error}` },
      { status: 500 },
    );
  }
}
