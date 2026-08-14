export interface ResumeData {
  info: {
    name: string;
    title: string;
    location: string;
    email: string;
    phone: string;
    linkedin: string;
  };
  summary: string;
  skills: unknown[];
  education: unknown[];
  experience: unknown[];
  certifications: unknown[];
  projects: unknown[];
}

function experienceStartSortKey(startDate: string | undefined): number {
  if (!startDate || typeof startDate !== "string") return 0;
  const s = startDate.trim();
  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return Number(mmYYYY[2]) * 100 + Number(mmYYYY[1]);
  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) return Number(yyyyMm[1]) * 100 + Number(yyyyMm[2]);
  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return Number(yyyy[1]) * 100;
  return 0;
}

const LANGUAGE_LINE = /^(json|javascript|typescript|ts|js|text|txt|code)\s*\r?\n/i;

export function stripMarkdownCodeFences(raw: string): string {
  const text = (raw || "").trim();
  const whole = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (whole) return whole[1].trim();
  const inner = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  return inner ? inner[1].trim() : text;
}

function sanitizeChatGptJsonText(raw: string): string {
  return stripMarkdownCodeFences(raw || "")
    .replace(/^\uFEFF/, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(LANGUAGE_LINE, "")
    .trim();
}

function repairTrailingCommas(text: string): string {
  return text.replace(/,\s*(?=[}\]])/g, "");
}

function parseJsonText(text: string): unknown | undefined {
  for (const candidate of [text, repairTrailingCommas(text)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* try next */
    }
  }
  return undefined;
}

function sliceBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function firstParseableJsonText(text: string): string | null {
  try {
    JSON.parse(text);
    return text;
  } catch {
    const repaired = repairTrailingCommas(text);
    try {
      JSON.parse(repaired);
      return repaired;
    } catch {
      return null;
    }
  }
}

/** Pull the first parseable `{ ... }` object out of ChatGPT output (headers, fences, CodeMirror chrome). */
export function extractJsonObject(raw: string): string | null {
  const cleaned = sanitizeChatGptJsonText(raw);
  if (!cleaned) return null;
  const slice = sliceBalancedObject(cleaned);
  return firstParseableJsonText(cleaned) ?? (slice ? firstParseableJsonText(slice) : null);
}

/** Parse ChatGPT JSON even when wrapped in markdown, language tags, or extra chrome. */
export function parseJsonFromChatGpt(raw: string): unknown | undefined {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return undefined;
  return parseJsonText(jsonText);
}

/** Default prompt asks for `{ "resume": ResumeData }`; Auto also accepts a bare resume object. */
export function unwrapResumePayload(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return parsed;
  const o = parsed as Record<string, unknown>;
  if (o.info && typeof o.info === "object" && !Array.isArray(o.info)) return parsed;
  if (o.resume && typeof o.resume === "object" && !Array.isArray(o.resume)) return o.resume;
  return parsed;
}

/** Validates and normalizes a profile-shaped JSON object into ResumeData. */
export function profileToResumeData(profile: unknown): ResumeData | null {
  if (!profile || typeof profile !== "object") return null;
  const p = profile as Record<string, unknown>;
  const info = p.info as Record<string, string> | undefined;
  if (!info || typeof info !== "object") return null;
  const experience = Array.isArray(p.experience)
    ? ([...p.experience] as ResumeData["experience"])
    : [];
  experience.sort(
    (a, b) =>
      experienceStartSortKey((b as { startDate?: string }).startDate) -
      experienceStartSortKey((a as { startDate?: string }).startDate)
  );
  return {
    info: {
      name: String(info.name ?? ""),
      title: String(info.title ?? ""),
      location: String(info.location ?? ""),
      email: String(info.email ?? ""),
      phone: String(info.phone ?? ""),
      linkedin: String(info.linkedin ?? ""),
    },
    summary: typeof p.summary === "string" ? p.summary : "",
    skills: Array.isArray(p.skills) ? p.skills : [],
    education: Array.isArray(p.education) ? p.education : [],
    experience,
    certifications: Array.isArray(p.certifications) ? p.certifications : [],
    projects: Array.isArray(p.projects) ? p.projects : [],
  };
}

/** Parse ChatGPT code-block output and validate as resume JSON. */
export function parseAndValidateResumeFromCode(
  rawCode: string
): { resume: ResumeData } | { error: string } {
  const trimmed = rawCode.trim();
  if (!trimmed) return { error: "Empty resume response" };

  const parsed = unwrapResumePayload(parseJsonFromChatGpt(trimmed));
  if (parsed === undefined) return { error: "Response is not valid JSON" };
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Resume JSON must be an object" };
  }

  const resume = profileToResumeData(parsed);
  if (!resume) {
    return { error: "Resume JSON is missing required profile.info" };
  }
  return { resume };
}
