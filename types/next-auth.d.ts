import "next-auth";
import type { UserRole } from "@/lib/userRole";

declare module "next-auth" {
  interface User {
    id: string;
    email?: string | null;
    role?: UserRole;
    avatar?: string | null;
  }

  interface Session {
    user: {
      id: string;
      email?: string | null;
      role?: UserRole;
      avatar?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role?: UserRole;
    avatar?: string | null;
  }
}
