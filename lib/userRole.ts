import { USER_ROLES, type UserRole } from "@/types";

export { USER_ROLES, type UserRole };

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  bidder: "Bidder",
  interviewee: "Interviewee",
};

export function isUserRole(value: unknown): value is UserRole {
  return value === "admin" || value === "bidder" || value === "interviewee";
}

/** Coerce a stored/session value to a valid `UserRole`. */
export function normalizeUserRole(role: unknown): UserRole {
  if (isUserRole(role)) return role;
  return "interviewee";
}

export function isAdminRole(role: unknown): boolean {
  return role === "admin";
}

export function isBidderRole(role: unknown): boolean {
  return role === "bidder";
}

/** Dashboard app: admin and interviewee only. */
export function canAccessMainApp(role: unknown): boolean {
  return role === "admin" || role === "interviewee";
}

export function signedInHomePath(role: unknown): string {
  return isBidderRole(role) ? "/bidder/dashboard" : "/dashboard";
}
