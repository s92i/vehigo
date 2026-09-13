import { NextRequest, NextResponse } from "next/server";
import { auth } from "./auth";

const PUBLIC_ROUTES = ["/", "/services", "/about", "/forgot-password", "/reset-password"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    /\.(png|jpg|jpeg|gif|svg|webp|ico)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  if (PUBLIC_ROUTES.includes(pathname)) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const session = await auth();

  if (!session) {
    if (pathname.startsWith("/api")) {
      return Response.json({ message: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.redirect(new URL("/", req.url));
  }
  // Stripe authenticates this endpoint with its signed raw request body.
  if (pathname === "/api/payments/webhook") return NextResponse.next();

  const role = session.user?.role;

  if (pathname.startsWith("/admin")) {
    if (role !== "admin") {
      return NextResponse.redirect(new URL("/", req.url));
    }
  }

  if (pathname.startsWith("/partner")) {
    if (pathname.startsWith("/partner/onboarding")) {
      const isVehicleStep = pathname === "/partner/onboarding/vehicle";
      const canAccessOnboarding =
        role === "partner" || (isVehicleStep && role === "user");

      if (!canAccessOnboarding) {
        return NextResponse.redirect(new URL("/", req.url));
      }

      return NextResponse.next();
    }
    if (role !== "partner") {
      return NextResponse.redirect(new URL("/", req.url));
    }
  }

  if (pathname.startsWith("/api") && !session.user) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
