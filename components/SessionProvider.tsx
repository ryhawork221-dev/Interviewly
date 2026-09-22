"use client";

import { SessionProvider as NextAuthSessionProvider, useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect } from "react";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/privacy-policy" ||
    pathname === "/admin/auth" ||
    pathname.startsWith("/admin/auth/")
  );
}

/** Sends an open tab to sign-in once the server reports the JWT is no longer valid. */
function RevokedSessionRedirect() {
  const { status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status !== "unauthenticated") return;
    if (isPublicPath(pathname)) return;
    router.replace(pathname.startsWith("/admin") ? "/admin/auth" : "/auth");
  }, [status, pathname, router]);

  return null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  return (
    <NextAuthSessionProvider refetchInterval={5} refetchOnWindowFocus>
      <RevokedSessionRedirect />
      {children}
    </NextAuthSessionProvider>
  );
}
