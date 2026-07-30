import "next-auth";

declare module "next-auth" {
  interface User {
    id: string;
    email?: string | null;
    isAdmin?: boolean;
    avatar?: string | null;
  }

  interface Session {
    user: {
      id: string;
      email?: string | null;
      isAdmin?: boolean;
      avatar?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    isAdmin?: boolean;
    avatar?: string | null;
  }
}
