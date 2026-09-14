export type SignupRole = "user" | "partner";

export const SIGNUP_ROLE_COOKIE = "vehigo-signup-role";

export function isSignupRole(value: unknown): value is SignupRole {
  return value === "user" || value === "partner";
}

export function signupDestination(role: SignupRole) {
  return role === "partner" ? "/partner/onboarding/vehicle" : "/user/book";
}
