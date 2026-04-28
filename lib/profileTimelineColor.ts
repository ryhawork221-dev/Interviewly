/** Stable palette index from profile id (Mongo hex or any string). */
export function profileColorIndex(profileId: string, modulo: number): number {
  let h = 2166136261;
  for (let i = 0; i < profileId.length; i++) {
    h ^= profileId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % modulo;
}

/** Full Tailwind class strings: saturated bg + white text (readable on calendar slots). */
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

/** Dashed outline for rescheduled slots (no fill), keyed by profile like filled slots. */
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
