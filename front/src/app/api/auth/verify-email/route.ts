// Legacy plaintext codes cannot bypass the shared OTP flow.
export async function POST() {
  return Response.json({ message: "Please restart sign-in or signup to request a new verification code." }, { status: 410 });
}
