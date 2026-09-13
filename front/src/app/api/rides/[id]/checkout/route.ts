import { isValidObjectId } from "mongoose";
import Ride from "@/models/ride.model";
import { currentUser, failure, json, presentRide, readBody, RideError } from "@/features/rides/server";
import { confirmCheckout, onlinePaymentAvailable, reconcilePayment } from "@/features/rides/payments";

type Context = { params: Promise<{ id: string }> };
async function ownedRide(context: Context) {
  const user = await currentUser("user");
  const { id } = await context.params;
  if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
  const ride = await Ride.findOne({ _id: id, rider: user._id }).lean();
  if (!ride) throw new RideError("Trip not found.", 404);
  return ride;
}

export async function GET(_request: Request, context: Context) {
  try {
    let ride = await ownedRide(context);
    if (ride.paymentAttempt) ride = await reconcilePayment(String(ride._id));
    return json({ ride: presentRide(ride, false, true), onlineAvailable: onlinePaymentAvailable() });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const ride = await ownedRide(context);
    const { method } = await readBody(request);
    if (method !== "cash" && method !== "card") throw new RideError("Choose cash or online payment.");
    const result = await confirmCheckout(ride, method);
    return json({ ...result, ride: presentRide(result.ride, false, true) });
  } catch (error) { return failure(error); }
}
