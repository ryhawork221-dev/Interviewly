import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/auth");
  return (
    <>
      <Navbar />
      <main className="flex h-svh flex-col overflow-y-auto pt-14">{children}</main>
    </>
  );
}
