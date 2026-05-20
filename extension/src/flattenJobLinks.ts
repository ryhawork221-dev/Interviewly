/**
 * Flattens nested job-links JSON (e.g. data/links.json: batch → profile → URL[])
 * into a de-duplicated list of http(s) URLs.
 */
export function flattenJobLinksFromJson(data: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  function isJobUrl(s: string): boolean {
    const t = s.trim();
    return /^https?:\/\//i.test(t);
  }

  function walk(node: unknown): void {
    if (node == null) return;
    if (typeof node === "string") {
      if (isJobUrl(node)) {
        const u = node.trim();
        if (!seen.has(u)) {
          seen.add(u);
          out.push(u);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node === "object") {
      for (const v of Object.values(node as Record<string, unknown>)) {
        walk(v);
      }
    }
  }

  walk(data);
  return out;
}
