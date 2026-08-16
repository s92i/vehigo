type UserRole = "admin" | "partner" | "user";

declare module "next-auth" {
  interface User {
    role: UserRole;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: UserRole;
  }
}

export {};
