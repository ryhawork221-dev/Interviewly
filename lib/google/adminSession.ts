import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isAdminRole, isBidderRole } from "@/lib/userRole";

export interface AdminSessionInfo {
  isAdmin: boolean;
  email: string;
}

export interface GmailInboxSessionInfo {
  email: string;
  isAdmin: boolean;
  isBidder: boolean;
}

/** Resolve the current session and whether the user is an admin. */
export async function getAdminSession(): Promise<AdminSessionInfo> {
  const session = await getServerSession(authOptions);
  const isAdmin = isAdminRole(session?.user?.role);
  const email = session?.user?.email ?? "";
  return { isAdmin, email };
}

/** Session for webhook inbox APIs shared by admin and bidder. */
export async function getGmailInboxSession(): Promise<GmailInboxSessionInfo> {
  const session = await getServerSession(authOptions);
  return {
    email: session?.user?.email ?? "",
    isAdmin: isAdminRole(session?.user?.role),
    isBidder: isBidderRole(session?.user?.role),
  };
}
