import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { isAdminRole, isBidderRole } from "@/lib/userRole";
import { AdminLayoutClient } from "@/components/AdminLayoutClient";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  const isAdmin = isAdminRole(session?.user?.role);
  if (!session) redirect("/admin/auth");
  if (isBidderRole(session.user.role)) redirect("/bidder/dashboard");
  if (!isAdmin) redirect("/");
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
