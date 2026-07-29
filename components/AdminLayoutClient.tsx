"use client";

import { usePathname } from "next/navigation";
import { AdminNavbar } from "./AdminNavbar";

export function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === "/admin/auth";
  return (
    <>
      {!isAuthPage && <AdminNavbar />}
      <main
        className={
          isAuthPage
            ? "min-h-screen bg-background text-foreground"
            : "flex h-svh flex-col overflow-y-auto bg-background pt-14 text-foreground"
        }
      >
        {children}
      </main>
    </>
  );
}
