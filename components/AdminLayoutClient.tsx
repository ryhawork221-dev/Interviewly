"use client";

import { usePathname } from "next/navigation";
import { AdminNavbar } from "./AdminNavbar";

export function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === "/admin/auth";
  if (isAuthPage) {
    return <main className="min-h-screen bg-background text-foreground">{children}</main>;
  }
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
      <AdminNavbar />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
