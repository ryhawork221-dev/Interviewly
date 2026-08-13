/** Per-field include/exclude rules for Gmail → OpenAI classify gating. */

export interface FieldFilterRules {
  /** Match at least one (OR). Empty = no include constraint. */
  include: string[];
  /** Match none. Empty = no exclude constraint. */
  exclude: string[];
}

/**
 * One full filter: from/to/subject/content/timeAfter are AND'd.
 * Within each field's include list, patterns are OR'd.
 * Exclude patterns reject if any match.
 */
export interface ClassifyFilterGroup {
  from: FieldFilterRules;
  to: FieldFilterRules;
  subject: FieldFilterRules;
  content: FieldFilterRules;
  /** ISO datetime — only match mail at/after this time. null = no time gate. */
  timeAfter: string | null;
}

/**
 * Watch classify settings: regex gate groups + OpenAI model/prompt.
 * Groups are OR'd (match if any group matches). Empty groups = classify all.
 */
export interface ClassifyFilters {
  groups: ClassifyFilterGroup[];
  model: string;
  prompt: string;
}

const FIELD_KEYS = ["from", "to", "subject", "content"] as const;
export type ClassifyFilterField = (typeof FIELD_KEYS)[number];

const MAX_PATTERNS_PER_LIST = 40;
const MAX_FILTER_GROUPS = 20;
const MAX_PROMPT_CHARS = 8_000;
const MAX_MODEL_CHARS = 80;

export const DEFAULT_CLASSIFY_MODEL = "gpt-4o-mini";

export const CLASSIFY_MODEL_OPTIONS = [
  "gpt-4o-mini",
  "gpt-4o",
  "gpt-4.1-mini",
  "gpt-4.1",
  "o4-mini",
] as const;

export const DEFAULT_CLASSIFY_PROMPT = `You classify inbound job-search and recruiting emails for Gmail labeling.

The input is a JSON object containing:
- subject
- body

Choose exactly one category:

interviews/schedule:
Live interview-related communications, including interview invitations, recruiter screens, scheduling, rescheduling, interview confirmations, requests for interview availability, or changes to an existing interview time.

interviews/ai-assessment:
Asynchronous or automated interview/assessment communications, including AI interviews, automated video interviews, one-way video interviews, coding assessments, technical assessments, online assessments, skills assessments, take-home assignments, or requests to complete an interview/assessment without a live interviewer.

important:
Important job-search or recruiting communications that do not fit the interview, opportunity, or rejection categories. Examples include offer-related communications, compensation discussions, requests for important candidate information or documents, background-check communications, onboarding-related hiring steps, and significant hiring-process updates.

opportunity:
Recruiter outreach, job opportunities, invitations to apply, potential roles, hiring-manager outreach, or initial discussions about a position where no interview or assessment has yet been requested.

rejection:
Application rejections, position closures, candidates not selected, candidates no longer being considered, withdrawn/cancelled positions, or confirmation that the candidate will not move forward.

other:
Application confirmations, generic application/status updates, verification codes, newsletters, marketing emails, administrative messages, or anything that does not clearly fit another category.

Classification rules:
- If the email is about scheduling, confirming, rescheduling, or coordinating a LIVE interview with a recruiter, hiring manager, interviewer, or interview panel, use "interviews/schedule".
- If the email asks the candidate to complete an ASYNCHRONOUS or AUTOMATED interview, use "interviews/ai-assessment".
- If the email contains an AI interview, one-way video interview, automated interview platform, coding test, technical assessment, online assessment, skills assessment, or take-home assignment, use "interviews/ai-assessment".
- If an email contains both a job opportunity and a live interview invitation or scheduling request, use "interviews/schedule".
- If an email contains both a job opportunity and an asynchronous interview/assessment request, use "interviews/ai-assessment".
- If an email contains both a live interview and an assessment, determine which action the candidate is primarily being asked to complete. Use "interviews/schedule" for a live interview and "interviews/ai-assessment" when the required action is an asynchronous/automated assessment.
- Use "opportunity" for initial recruiter outreach or discussion of a potential job when no interview or assessment has been requested.
- Use "rejection" when the candidate is explicitly no longer being considered, even if the email also contains general status information.
- Use "important" for significant hiring-related communications that are not an interview, opportunity, or rejection.
- Use "other" only when none of the other categories clearly applies.
- Base the classification on the actual content and intent of the email, not merely the subject line.

Examples:

1. "We'd like to schedule a 30-minute phone interview."
→ {"label":"interviews/schedule"}

2. "Please select a time for your technical interview."
→ {"label":"interviews/schedule"}

3. "Your interview has been confirmed for Tuesday at 2 PM."
→ {"label":"interviews/schedule"}

4. "Please complete your AI video interview using the link below."
→ {"label":"interviews/ai-assessment"}

5. "You have been invited to complete a HireVue assessment."
→ {"label":"interviews/ai-assessment"}

6. "Please complete the coding assessment within 72 hours."
→ {"label":"interviews/ai-assessment"}

7. "I have an exciting Senior Software Engineer opportunity I'd like to discuss."
→ {"label":"opportunity"}

8. "Thank you for applying. We have decided not to move forward."
→ {"label":"rejection"}

9. "Please provide your compensation expectations and work authorization information."
→ {"label":"important"}

10. "Thank you for applying to our Software Engineer position. We received your application."
→ {"label":"other"}

Return exactly one valid JSON object containing only the category label:

{"label":"interviews/schedule"}

The "label" value must be exactly one of:

interviews/schedule
interviews/ai-assessment
important
opportunity
other
rejection

Do not include an email address, label prefix, reason, additional field, Markdown, or explanatory text.`;

export function emptyFieldRules(): FieldFilterRules {
  return { include: [], exclude: [] };
}

export function emptyClassifyFilterGroup(): ClassifyFilterGroup {
  return {
    from: emptyFieldRules(),
    to: emptyFieldRules(),
    subject: emptyFieldRules(),
    content: emptyFieldRules(),
    timeAfter: null,
  };
}

export function emptyClassifyFilters(): ClassifyFilters {
  return {
    groups: [],
    model: DEFAULT_CLASSIFY_MODEL,
    prompt: DEFAULT_CLASSIFY_PROMPT,
  };
}

function normalizePatternList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const pat = item.trim();
    if (!pat || seen.has(pat)) continue;
    seen.add(pat);
    out.push(pat);
  }
  return out.slice(0, MAX_PATTERNS_PER_LIST);
}

function normalizeFieldRules(raw: unknown): FieldFilterRules {
  if (!raw || typeof raw !== "object") return emptyFieldRules();
  const o = raw as Record<string, unknown>;
  return {
    include: normalizePatternList(o.include),
    exclude: normalizePatternList(o.exclude),
  };
}

function normalizeTimeAfter(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const t = Date.parse(trimmed);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

export function normalizeClassifyFilterGroup(raw: unknown): ClassifyFilterGroup {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyClassifyFilterGroup();
  }
  const o = raw as Record<string, unknown>;
  return {
    from: normalizeFieldRules(o.from),
    to: normalizeFieldRules(o.to),
    subject: normalizeFieldRules(o.subject),
    content: normalizeFieldRules(o.content),
    timeAfter: normalizeTimeAfter(o.timeAfter),
  };
}

function normalizeModel(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_CLASSIFY_MODEL;
  const model = raw.trim().slice(0, MAX_MODEL_CHARS);
  return model || DEFAULT_CLASSIFY_MODEL;
}

function normalizePrompt(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_CLASSIFY_PROMPT;
  const prompt = raw.trim().slice(0, MAX_PROMPT_CHARS);
  return prompt || DEFAULT_CLASSIFY_PROMPT;
}

function normalizeGroups(raw: unknown): ClassifyFilterGroup[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length === 0) return [];
  if (typeof raw[0] === "string") {
    const group = emptyClassifyFilterGroup();
    group.content.include = normalizePatternList(raw);
    return isClassifyFilterGroupEmpty(group) ? [] : [group];
  }
  return raw
    .map(normalizeClassifyFilterGroup)
    .filter((g) => !isClassifyFilterGroupEmpty(g))
    .slice(0, MAX_FILTER_GROUPS);
}

function isLegacySingleFilterObject(raw: Record<string, unknown>): boolean {
  return (
    "from" in raw ||
    "to" in raw ||
    "subject" in raw ||
    "content" in raw ||
    "timeAfter" in raw
  );
}

/**
 * Accept:
 * - ClassifyFilters { groups, model, prompt }
 * - ClassifyFilterGroup[] (legacy)
 * - legacy single ClassifyFilterGroup object
 * - legacy string[] (content includes in one group)
 */
export function normalizeClassifyFilters(raw: unknown): ClassifyFilters {
  const base = emptyClassifyFilters();
  if (raw == null) return base;

  if (Array.isArray(raw)) {
    return { ...base, groups: normalizeGroups(raw) };
  }

  if (typeof raw === "object") {
    const o = raw as Record<string, unknown>;

    if (Array.isArray(o.groups) || "model" in o || "prompt" in o) {
      return {
        groups: normalizeGroups(o.groups ?? []),
        model: normalizeModel(o.model),
        prompt: normalizePrompt(o.prompt),
      };
    }

    if (isLegacySingleFilterObject(o)) {
      const group = normalizeClassifyFilterGroup(o);
      return {
        ...base,
        groups: isClassifyFilterGroupEmpty(group) ? [] : [group],
      };
    }
  }

  return base;
}

export function isClassifyFilterGroupEmpty(group: ClassifyFilterGroup): boolean {
  return classifyFilterGroupRuleCount(group) === 0;
}

export function isClassifyFiltersEmpty(filters: ClassifyFilters): boolean {
  return classifyFiltersRuleCount(filters) === 0;
}

export function classifyFilterGroupRuleCount(group: ClassifyFilterGroup): number {
  let n = 0;
  for (const key of FIELD_KEYS) {
    n += group[key].include.length + group[key].exclude.length;
  }
  if (group.timeAfter) n += 1;
  return n;
}

export function classifyFiltersRuleCount(filters: ClassifyFilters): number {
  return filters.groups.reduce((sum, g) => sum + classifyFilterGroupRuleCount(g), 0);
}

/** Case-insensitive regex; invalid regex falls back to literal substring. */
export function textMatchesPattern(text: string, pattern: string): boolean {
  const raw = pattern.trim();
  if (!raw) return false;
  try {
    return new RegExp(raw, "i").test(text);
  } catch {
    return text.toLowerCase().includes(raw.toLowerCase());
  }
}

function fieldPasses(text: string, rules: FieldFilterRules): boolean {
  if (rules.include.length > 0) {
    if (!rules.include.some((p) => textMatchesPattern(text, p))) return false;
  }
  if (rules.exclude.length > 0) {
    if (rules.exclude.some((p) => textMatchesPattern(text, p))) return false;
  }
  return true;
}

function messageTimeMs(msg: {
  date?: string;
  internalDateMs?: number | null;
}): number | null {
  if (typeof msg.internalDateMs === "number" && Number.isFinite(msg.internalDateMs)) {
    return msg.internalDateMs;
  }
  if (msg.date) {
    const t = Date.parse(msg.date);
    if (Number.isFinite(t)) return t;
  }
  return null;
}

function messageMatchesGroup(
  msg: {
    to?: string;
    from?: string;
    subject?: string;
    snippet?: string;
    textBody?: string;
    htmlBody?: string;
    date?: string;
    internalDateMs?: number | null;
  },
  group: ClassifyFilterGroup
): boolean {
  if (isClassifyFilterGroupEmpty(group)) return false;

  if (group.timeAfter) {
    const after = Date.parse(group.timeAfter);
    if (Number.isFinite(after)) {
      const msgMs = messageTimeMs(msg);
      if (msgMs == null || msgMs < after) return false;
    }
  }

  const content = [
    msg.snippet ?? "",
    msg.textBody ?? "",
    (msg.htmlBody ?? "").replace(/<[^>]+>/g, " "),
  ].join("\n");

  if (!fieldPasses(msg.from ?? "", group.from)) return false;
  if (!fieldPasses(msg.to ?? "", group.to)) return false;
  if (!fieldPasses(msg.subject ?? "", group.subject)) return false;
  if (!fieldPasses(content, group.content)) return false;

  return true;
}

/**
 * True when the message should be sent to OpenAI.
 * Empty groups = all mail. Groups are OR'd; fields inside a group are AND'd.
 */
export function messageMatchesClassifyFilters(
  msg: {
    to?: string;
    from?: string;
    subject?: string;
    snippet?: string;
    textBody?: string;
    htmlBody?: string;
    date?: string;
    internalDateMs?: number | null;
  },
  filters: ClassifyFilters
): boolean {
  if (isClassifyFiltersEmpty(filters)) return true;
  return filters.groups.some((group) => messageMatchesGroup(msg, group));
}

/** Code-style description of classify filter + model/prompt. */
export function formatClassifyFiltersCode(filters: ClassifyFilters): string {
  const quote = (s: string) => JSON.stringify(s);
  const active = filters.groups.filter((g) => !isClassifyFilterGroupEmpty(g));
  const promptPreview = filters.prompt.replace(/\s+/g, " ").trim().slice(0, 160);
  const promptSuffix = filters.prompt.trim().length > 160 ? "…" : "";

  const header = `model: ${quote(filters.model)}
prompt: ${quote(promptPreview + promptSuffix)}
`;

  if (active.length === 0) {
    return `${header}
// No field filters — classify all new Inbox mail
return true;`;
  }

  const fieldExpr = (field: ClassifyFilterField, rules: FieldFilterRules): string[] => {
    const lines: string[] = [];
    if (rules.include.length === 1) {
      lines.push(`${field}.match(${quote(rules.include[0]!)})`);
    } else if (rules.include.length > 1) {
      lines.push(
        `(${rules.include.map((p) => `${field}.match(${quote(p)})`).join(" || ")})`
      );
    }
    for (const p of rules.exclude) {
      lines.push(`!${field}.match(${quote(p)})`);
    }
    return lines;
  };

  const formatGroupBody = (group: ClassifyFilterGroup, indent: string): string => {
    const parts: string[] = [];
    for (const key of FIELD_KEYS) {
      parts.push(...fieldExpr(key, group[key]));
    }
    if (group.timeAfter) {
      parts.push(`date >= ${quote(group.timeAfter)}`);
    }
    if (parts.length === 0) return `${indent}true`;
    if (parts.length === 1) return `${indent}${parts[0]!}`;
    return parts.map((p, idx) => `${indent}${idx === 0 ? p : `&& ${p}`}`).join("\n");
  };

  if (active.length === 1) {
    return `${header}
// Match this filter (fields AND'd), then classify with model/prompt
return (
${formatGroupBody(active[0]!, "  ")}
);`;
  }

  const blocks = active.map((group, i) => {
    const body = formatGroupBody(group, "    ");
    return `  // filter ${i + 1}\n  (\n${body}\n  )`;
  });

  return `${header}
// Match ANY filter (OR); fields inside each filter are AND'd
return (
${blocks.join("\n  ||\n")}
);`;
}

/** Short human summary lines for the inbox banner. */
export function summarizeClassifyFilters(filters: ClassifyFilters): string[] {
  const lines: string[] = [`model ${filters.model}`];
  filters.groups.forEach((group, index) => {
    const parts: string[] = [];
    for (const key of FIELD_KEYS) {
      const rules = group[key];
      for (const p of rules.include) parts.push(`${key}≈${p}`);
      for (const p of rules.exclude) parts.push(`${key}≠${p}`);
    }
    if (group.timeAfter) parts.push(`after ${group.timeAfter}`);
    if (parts.length === 0) return;
    lines.push(
      filters.groups.length === 1
        ? parts.join(" · ")
        : `Filter ${index + 1}: ${parts.join(" · ")}`
    );
  });
  return lines;
}
