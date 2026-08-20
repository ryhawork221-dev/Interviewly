import { getServerSession } from "next-auth";
import type { Db, Document, WithId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { collections, getDb } from "@/lib/db";
import { isAdminRole, normalizeUserRole, type UserRole } from "@/lib/userRole";

export interface GraphQLContext {
  db: Db;
  /** Authenticated email (already normalized to lowercase at login), or null. */
  email: string | null;
  role: UserRole | null;
  isAdmin: boolean;
  /** Loads (and memoizes for this request) the full user document. */
  loadUser: () => Promise<WithId<Document> | null>;
  /** Incoming HTTP request (subscriptions: aborts when the client disconnects). */
  request?: Request;
}

/**
 * Built once per GraphQL request. Resolves the session up front and exposes a
 * memoized user loader so resolvers/middleware don't each re-query the user.
 */
export async function createGraphQLContext(): Promise<GraphQLContext> {
  const session = await getServerSession(authOptions);
  const db = await getDb();
  const email = session?.user?.email ?? null;
  const role = session?.user
    ? normalizeUserRole((session.user as { role?: UserRole }).role)
    : null;
  const isAdmin = isAdminRole(role);

  let userCache: WithId<Document> | null | undefined;
  const loadUser = async (): Promise<WithId<Document> | null> => {
    if (userCache !== undefined) return userCache;
    if (!email) {
      userCache = null;
      return null;
    }
    userCache = (await db
      .collection(collections.users)
      .findOne({ email })) as WithId<Document> | null;
    return userCache;
  };

  return { db, email, role, isAdmin, loadUser };
}
