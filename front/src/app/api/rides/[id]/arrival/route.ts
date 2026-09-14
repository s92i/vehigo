import { isValidObjectId } from "mongoose";
import Ride from "@/models/ride.model";
import { currentUser, failure, json, RideError } from "@/features/rides/server";
import { pickupArrival } from "@/features/rides/arrival-server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser("user");
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
    const ride = await Ride.findOne({ _id: id, rider: user._id }).lean();
    if (!ride) throw new RideError("Trip not found.", 404);
    return json(await pickupArrival(ride));
  } catch (error) { return failure(error); }
}
