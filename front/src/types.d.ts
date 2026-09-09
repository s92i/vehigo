type UserRole = "admin" | "partner" | "user";

declare module "next-auth" {
  interface User {
    role: UserRole;
    sessionVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: UserRole;
    sessionVersion?: number;
  }
}

export {};
