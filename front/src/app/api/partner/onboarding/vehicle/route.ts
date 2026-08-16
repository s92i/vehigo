import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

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
    if (
      typeof type !== "string" ||
      typeof number !== "string" ||
      typeof model !== "string" ||
      !type.trim() ||
      !number.trim() ||
      !model.trim()
    ) {
      return Response.json(
        { message: "Missing required details" },
        { status: 400 },
      );
    }

    const vehicleNumber = number.trim().toUpperCase();

    if (!VEHICLE_REGEX.test(vehicleNumber)) {
      return Response.json(
        { message: "Invalid vehicle number format" },
        { status: 400 },
      );
    }

    const duplicate = await Vehicle.findOne({
      number: vehicleNumber,
      owner: { $ne: user._id },
    });
    if (duplicate) {
      return Response.json(
        { message: "Vehicle already registered" },
        { status: 400 },
      );
    }

    let vehicle = await Vehicle.findOne({ owner: user._id });
    let status = 200;

    if (vehicle) {
      vehicle.type = type;
      vehicle.number = vehicleNumber;
      vehicle.model = model.trim();
      vehicle.status = "pending";
      vehicle.rejectionReason = undefined;
      await vehicle.save();
    } else {
      vehicle = await Vehicle.create({
        owner: user._id,
        type,
        number: vehicleNumber,
        model: model.trim(),
      });
      status = 201;
    }

    if (user.partnerOnboardingSteps < 1) {
      user.partnerOnboardingSteps = 1;
    }

    user.role = "partner";
    await user.save();

    return Response.json(vehicle, { status });
  } catch (error) {
    return Response.json(
      { message: `vehicle error ${error}` },
      { status: 500 },
    );
  }
}

export async function GET() {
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

    const vehicle = await Vehicle.findOne({ owner: user._id });
    if (vehicle) {
      return Response.json(vehicle, { status: 200 });
    } else {
      return Response.json(null, { status: 200 });
    }
  } catch (error) {
    return Response.json(
      { message: `get vehicle error ${error}` },
      { status: 500 },
    );
  }
}
