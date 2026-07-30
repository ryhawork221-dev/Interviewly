import type { CSSProperties } from "react";
import { normalizeHexColor } from "@/lib/profileJson";

/** Stable palette index from profile id (Mongo hex or any string). */
export function profileColorIndex(profileId: string, modulo: number): number {
  let h = 2166136261;
  for (let i = 0; i < profileId.length; i++) {
    h ^= profileId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % modulo;
}

/** Fallback hex palette aligned with former Tailwind slot colors. */
export const PROFILE_FALLBACK_HEX = [
  "#0284C7", // sky-600
  "#7C3AED", // violet-600
  "#059669", // emerald-600
  "#D97706", // amber-600
  "#E11D48", // rose-600
  "#0891B2", // cyan-600
  "#C026D3", // fuchsia-600
  "#65A30D", // lime-600
  "#EA580C", // orange-600
  "#4F46E5", // indigo-600
] as const;

export function resolveProfileColor(
  profileId: string,
  color?: string | null,
): string {
  return (
    normalizeHexColor(color) ??
    PROFILE_FALLBACK_HEX[
      profileColorIndex(profileId, PROFILE_FALLBACK_HEX.length)
    ] ??
    PROFILE_FALLBACK_HEX[0]
  );
}

export function profileSlotStyle(color: string): CSSProperties {
  return {
    backgroundColor: color,
    borderColor: color,
    color: "#fff",
  };
}

/** Transparent fill + strong profile-colored border (rescheduled / canceled slots). */
export function profileOutlineBorderStyle(color: string): CSSProperties {
  return {
    borderColor: color,
    borderWidth: 2,
    borderStyle: "solid",
  };
}

/** @deprecated Use profileOutlineBorderStyle */
export function profileRescheduledBorderStyle(color: string): CSSProperties {
  return profileOutlineBorderStyle(color);
}

export function profileCheckboxStyle(color: string): CSSProperties {
  return {
    backgroundColor: color,
    borderColor: color,
  };
}

export function profileDotStyle(color: string): CSSProperties {
  return {
    backgroundColor: color,
  };
}

/** Soft table badge: tinted fill + strong text/border in the profile color. */
export function profileBadgeStyle(color: string): CSSProperties {
  return {
    backgroundColor: `${color}26`,
    borderColor: `${color}99`,
    color,
  };
}

/** @deprecated Prefer resolveProfileColor + inline styles. */
export const PROFILE_SLOT_PALETTES = [
  "border-sky-700/90 bg-sky-600 text-white hover:opacity-95 dark:border-sky-500 dark:bg-sky-700 dark:text-white dark:hover:opacity-95",
  "border-violet-700/90 bg-violet-600 text-white hover:opacity-95 dark:border-violet-500 dark:bg-violet-700 dark:text-white dark:hover:opacity-95",
  "border-emerald-700/90 bg-emerald-600 text-white hover:opacity-95 dark:border-emerald-500 dark:bg-emerald-700 dark:text-white dark:hover:opacity-95",
  "border-amber-800/90 bg-amber-600 text-white hover:opacity-95 dark:border-amber-500 dark:bg-amber-700 dark:text-white dark:hover:opacity-95",
  "border-rose-700/90 bg-rose-600 text-white hover:opacity-95 dark:border-rose-500 dark:bg-rose-700 dark:text-white dark:hover:opacity-95",
  "border-cyan-700/90 bg-cyan-600 text-white hover:opacity-95 dark:border-cyan-500 dark:bg-cyan-700 dark:text-white dark:hover:opacity-95",
  "border-fuchsia-700/90 bg-fuchsia-600 text-white hover:opacity-95 dark:border-fuchsia-500 dark:bg-fuchsia-700 dark:text-white dark:hover:opacity-95",
  "border-lime-800/90 bg-lime-600 text-white hover:opacity-95 dark:border-lime-500 dark:bg-lime-700 dark:text-white dark:hover:opacity-95",
  "border-orange-700/90 bg-orange-600 text-white hover:opacity-95 dark:border-orange-500 dark:bg-orange-700 dark:text-white dark:hover:opacity-95",
  "border-indigo-700/90 bg-indigo-600 text-white hover:opacity-95 dark:border-indigo-500 dark:bg-indigo-700 dark:text-white dark:hover:opacity-95",
] as const;

export function profileSlotClassNames(profileId: string): string {
  const i = profileColorIndex(profileId, PROFILE_SLOT_PALETTES.length);
  return PROFILE_SLOT_PALETTES[i] ?? PROFILE_SLOT_PALETTES[0];
}

export const PROFILE_RESCHEDULED_BORDER_ONLY = [
  "border-sky-600 dark:border-sky-400",
  "border-violet-600 dark:border-violet-400",
  "border-emerald-600 dark:border-emerald-400",
  "border-amber-700 dark:border-amber-500",
  "border-rose-600 dark:border-rose-400",
  "border-cyan-600 dark:border-cyan-400",
  "border-fuchsia-600 dark:border-fuchsia-400",
  "border-lime-700 dark:border-lime-500",
  "border-orange-600 dark:border-orange-400",
  "border-indigo-600 dark:border-indigo-400",
] as const;

export function profileRescheduledBorderClass(profileId: string): string {
  const i = profileColorIndex(profileId, PROFILE_RESCHEDULED_BORDER_ONLY.length);
  return PROFILE_RESCHEDULED_BORDER_ONLY[i] ?? PROFILE_RESCHEDULED_BORDER_ONLY[0];
}

export const PROFILE_CHECKBOX_COLORS = [
  "bg-sky-600 border-sky-600",
  "bg-violet-600 border-violet-600",
  "bg-emerald-600 border-emerald-600",
  "bg-amber-600 border-amber-600",
  "bg-rose-600 border-rose-600",
  "bg-cyan-600 border-cyan-600",
  "bg-fuchsia-600 border-fuchsia-600",
  "bg-lime-600 border-lime-600",
  "bg-orange-600 border-orange-600",
  "bg-indigo-600 border-indigo-600",
] as const;

export function profileCheckboxClassNames(profileId: string): string {
  const i = profileColorIndex(profileId, PROFILE_CHECKBOX_COLORS.length);
  return PROFILE_CHECKBOX_COLORS[i] ?? PROFILE_CHECKBOX_COLORS[0];
}

export const PROFILE_DOT_COLORS = [
  "bg-sky-500",
  "bg-violet-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-fuchsia-500",
  "bg-lime-500",
  "bg-orange-500",
  "bg-indigo-500",
] as const;

export function profileDotClassNames(profileId: string): string {
  const i = profileColorIndex(profileId, PROFILE_DOT_COLORS.length);
  return PROFILE_DOT_COLORS[i] ?? PROFILE_DOT_COLORS[0];
}

export const INTERVIEWEE_CHECKBOX_COLORS = [
  "bg-blue-600 border-blue-600",
  "bg-teal-600 border-teal-600",
  "bg-purple-600 border-purple-600",
  "bg-pink-600 border-pink-600",
  "bg-green-600 border-green-600",
  "bg-yellow-600 border-yellow-600",
  "bg-red-600 border-red-600",
  "bg-slate-600 border-slate-600",
  "bg-orange-500 border-orange-500",
  "bg-cyan-700 border-cyan-700",
] as const;

export function intervieweeCheckboxClassNames(intervieweeId: string): string {
  const i = profileColorIndex(intervieweeId, INTERVIEWEE_CHECKBOX_COLORS.length);
  return INTERVIEWEE_CHECKBOX_COLORS[i] ?? INTERVIEWEE_CHECKBOX_COLORS[0];
}
