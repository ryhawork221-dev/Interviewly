import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { collections } from "./db";
import { ObjectId } from "mongodb";
import { normalizeUserRole, type UserRole } from "./userRole";

/** Missing or non-numeric versions are 0 so existing accounts stay signed in. */
export function sessionVersionOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * JWT logins stay valid until this matches the user document.
 * False when the account is missing, banned, or the version was bumped.
 * Database errors fail open so a blip does not sign everyone out.
 */
async function sessionStillValid(token: { id?: string; sessionVersion?: number }): Promise<boolean> {
  const id = token.id;
  if (!id || !ObjectId.isValid(id)) return false;
  try {
    const db = await getDb();
    const user = await db.collection(collections.users).findOne(
      { _id: new ObjectId(id) },
      { projection: { banned: 1, sessionVersion: 1 } }
    );
    if (!user || user.banned === true) return false;
    return sessionVersionOf(user.sessionVersion) === sessionVersionOf(token.sessionVersion);
  } catch (error) {
    console.error("Session validation failed", error);
    return true;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const db = await getDb();
        const user = await db.collection(collections.users).findOne({
          email: credentials.email.toLowerCase(),
        });
        if (!user || !user.password) return null;
        if (user.banned) return null;
        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) return null;
        const role = normalizeUserRole(user.role);
        return {
          id: user._id.toString(),
          email: user.email,
          role,
          avatar: typeof user.avatar === "string" ? user.avatar : null,
          sessionVersion: sessionVersionOf(user.sessionVersion),
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.role = normalizeUserRole((user as { role?: UserRole }).role);
        token.avatar = (user as { avatar?: string | null }).avatar ?? null;
        token.sessionVersion = sessionVersionOf(
          (user as { sessionVersion?: number }).sessionVersion
        );
        return token;
      }
      if (!(await sessionStillValid(token))) {
        return { id: "" };
      }
      if (trigger === "update" && session && typeof session === "object") {
        const next = session as { avatar?: string | null };
        if ("avatar" in next) {
          token.avatar = next.avatar ?? null;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (!token?.id) {
        return {} as typeof session;
      }
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = normalizeUserRole(token.role);
        session.user.avatar = (token.avatar as string | null | undefined) ?? null;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth",
  },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
};

export async function getUserIdByEmail(email: string): Promise<ObjectId | null> {
  const db = await getDb();
  const user = await db.collection(collections.users).findOne({ email: email.toLowerCase() });
  return user ? (user._id as ObjectId) : null;
}
