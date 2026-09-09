import NextAuth, { customFetch } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import connectDb from "./lib/db";
import bcrypt from "bcryptjs";
import Google from "next-auth/providers/google";
import User from "./models/user.model";
import { googleOAuthFetch } from "./lib/googleOAuthFetch";

const authSecret = process.env.AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        email: {
          type: "email",
          label: "Email",
          placeholder: "johndoe@gmail.com",
        },
        password: {
          type: "password",
          label: "Password",
          placeholder: "*****",
        },
      },
      async authorize(credentials) {
        if (
          typeof credentials.email !== "string" ||
          typeof credentials.password !== "string"
        ) {
          return null;
        }

        const email = credentials.email.trim().toLowerCase();
        const password = credentials.password;

        if (!email || !password) {
          return null;
        }

        await connectDb();
        const user = await User.findOne({ email });

        if (!user?.password || user.isEmailVerified === false) {
          return null;
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
          return null;
        }

        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          sessionVersion: user.sessionVersion ?? 0,
        };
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
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        if (!user.email) {
          return false;
        }

        await connectDb();
        const email = user.email.trim().toLowerCase();
        let dbUser = await User.findOne({ email });

        if (!dbUser) {
          dbUser = await User.create({
            name: user.name?.trim() || email.split("@")[0],
            email,
          });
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
