import "server-only";

import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User, { type IUser } from "@/models/user.model";

export class OnboardingRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OnboardingRequestError";
  }
}

export const getCurrentOnboardingUser = async (): Promise<IUser | null> => {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();

  if (!email) {
    return null;
  }

  await connectDb();
  return User.findOne({ email });
};

export const requireOnboardingUser = async ({
  allowedRoles,
  minimumCompletedStep = 0,
}: {
  allowedRoles: IUser["role"][];
  minimumCompletedStep?: number;
}) => {
  const user = await getCurrentOnboardingUser();

  if (!user) {
    throw new OnboardingRequestError("Unauthorized", 401);
  }

  if (!allowedRoles.includes(user.role)) {
    throw new OnboardingRequestError("Partner account required", 403);
  }

  if (user.partnerOnboardingSteps < minimumCompletedStep) {
    throw new OnboardingRequestError(
      "Complete the previous onboarding step first",
      409,
    );
  }

  return user;
};

export const onboardingErrorResponse = (
  error: unknown,
  fallbackMessage: string,
) => {
  if (error instanceof OnboardingRequestError) {
    return Response.json({ message: error.message }, { status: error.status });
  }

  console.error(fallbackMessage, error);
  return Response.json({ message: fallbackMessage }, { status: 500 });
};

