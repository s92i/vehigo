import NextAuth, { customFetch } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import connectDb from "./lib/db";
import { authenticateOtp } from "@/features/auth/server/otp";
import Google from "next-auth/providers/google";
import User from "./models/user.model";
import { googleOAuthFetch } from "./lib/googleOAuthFetch";
import { cookies } from "next/headers";
import { SIGNUP_ROLE_COOKIE } from "@/features/auth/signup-role";

const authSecret = process.env.AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        challengeId: { type: "text", label: "Verification request" },
        otp: { type: "text", label: "Verification code" },
      },
      async authorize(credentials) {
        return authenticateOtp(credentials);
      },
    }),
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: "https://accounts.google.com/o/oauth2/v2/auth",
      token: "https://oauth2.googleapis.com/token",
      userinfo: "https://openidconnect.googleapis.com/v1/userinfo",
      [customFetch]: googleOAuthFetch,
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        if (!user.email || profile?.email_verified !== true) {
          return false;
        }

        await connectDb();
        const email = user.email.trim().toLowerCase();
        let dbUser = await User.findOne({ email });

        // A phone signup has not proved ownership of its claimed email. Never
        // auto-link a Google identity to an account another phone may control.
        if (dbUser?.verifiedPhoneNumber && !dbUser.isEmailVerified) return false;

        if (!dbUser) {
          const cookieStore = await cookies();
          const role = cookieStore.get(SIGNUP_ROLE_COOKIE)?.value === "partner" ? "partner" : "user";
          dbUser = await User.create({
            name: user.name?.trim() || email.split("@")[0],
            email,
            isEmailVerified: true,
            role,
          });
        }

        if (!dbUser.isEmailVerified) {
          await User.updateOne({ _id: dbUser._id }, { $set: { isEmailVerified: true } });
        }
        user.id = dbUser._id.toString();
        user.name = dbUser.name;
        user.email = dbUser.email;
        user.role = dbUser.role;
        user.sessionVersion = dbUser.sessionVersion ?? 0;
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.name = user.name;
        token.id = user.id;
        token.email = user.email;
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 0;
      } else if (token.email) {
        await connectDb();

        const dbUser = await User.findOne({
          email: token.email.trim().toLowerCase(),
        })
          .select("_id name email role sessionVersion")
          .lean();

        if (!dbUser || (token.sessionVersion ?? 0) !== (dbUser.sessionVersion ?? 0)) {
          return null;
        }

        token.id = dbUser._id.toString();
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.role = dbUser.role;
      }

      return token;
    },
    async session({ token, session }) {
      if (session.user) {
        const role = token.role;

        session.user.name = token.name;
        session.user.id = token.id as string;
        session.user.email = token.email as string;
        session.user.role =
          role === "admin" || role === "partner" || role === "user"
            ? role
            : "user";
      }

      return session;
    },
  },
  session: {
    strategy: "jwt",
    maxAge: 10 * 24 * 60 * 60,
  },
  secret: authSecret,
});
