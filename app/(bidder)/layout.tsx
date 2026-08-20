import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { isBidderRole, signedInHomePath } from "@/lib/userRole";
import { BidderNavbar } from "@/components/BidderNavbar";

export default async function BidderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/auth");
  if (!isBidderRole(session.user.role)) redirect(signedInHomePath(session.user.role));
  return (
    <>
      <BidderNavbar />
      <main className="flex h-svh flex-col overflow-y-auto pt-14">{children}</main>
    </>
  );
}
