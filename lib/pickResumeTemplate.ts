/** Prefer an id that still exists, then the default template, then the first one. */
export function pickResumeTemplate<T extends { _id: string; default?: boolean }>(
  templates: T[],
  preferredId?: string | null
): T | undefined {
  if (preferredId) {
    const match = templates.find((template) => template._id === preferredId);
    if (match) return match;
  }
  return templates.find((template) => template.default) ?? templates[0];
}
