import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { DesktopHandoff } from "./DesktopHandoff";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Open Cuiz",
};

export default async function DesktopAuthPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth?callbackUrl=/auth/desktop");
  }
  return <DesktopHandoff />;
}
