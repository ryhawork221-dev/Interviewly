import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export interface AdminSessionInfo {
  isAdmin: boolean;
  email: string;
}

/** Resolve the current session and whether the user is an admin. */
export async function getAdminSession(): Promise<AdminSessionInfo> {
  const session = await getServerSession(authOptions);
  const isAdmin = session ? Boolean((session.user as { isAdmin?: boolean }).isAdmin) : false;
  const email = session?.user?.email ?? "";
  return { isAdmin, email };
}
