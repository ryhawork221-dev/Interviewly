import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { collections } from "./db";
import { ObjectId } from "mongodb";
import { normalizeUserRole, type UserRole } from "./userRole";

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
