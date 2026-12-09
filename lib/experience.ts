import type { ExperienceItem, ExperiencePosition } from "@/types";

export type ExperienceValidationIssue = {
  path: string;
  message: string;
};

const PRESENT_RE = /^present$/i;

/** Parse resume dates like "01/2018", "Jan 2016", "2018", "Present" → sortable YYYYMM (Present → 999912). */
export function experienceDateSortKey(date: string | undefined): number {
  if (!date || typeof date !== "string") return 0;
  const s = date.trim();
  if (!s) return 0;
  if (PRESENT_RE.test(s)) return 9999 * 100 + 12;

  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return Number(mmYYYY[2]) * 100 + Number(mmYYYY[1]);

  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (yyyyMm) return Number(yyyyMm[1]) * 100 + Number(yyyyMm[2]);

  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return Number(yyyy[1]) * 100;

  const monYYYY = s.match(
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})$/i
  );
  if (monYYYY) {
    const months: Record<string, number> = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12,
    };
    const m = months[monYYYY[1]!.slice(0, 3).toLowerCase()] ?? 0;
    return Number(monYYYY[2]) * 100 + m;
  }

  return 0;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v != null ? String(v) : "";
}

function normalizeLines(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((line) => str(line));
}

function nonEmptyLines(lines: string[]): string[] {
  return lines.map((l) => l.trim()).filter(Boolean);
}

export function sortPositionsReverseChronological(
  positions: ExperiencePosition[]
): ExperiencePosition[] {
  return [...positions].sort(
    (a, b) =>
      experienceDateSortKey(b.startDate) - experienceDateSortKey(a.startDate) ||
      experienceDateSortKey(b.endDate) - experienceDateSortKey(a.endDate)
  );
}

export function mostRecentPosition(
  positions: ExperiencePosition[]
): ExperiencePosition | undefined {
  const sorted = sortPositionsReverseChronological(positions);
  return sorted[0];
}

/** Keep parent title aligned with the most recent nested position. */
export function syncExperienceTitleFromPositions(exp: ExperienceItem): ExperienceItem {
  if (!exp.positions?.length) return exp;
  const recent = mostRecentPosition(exp.positions);
  if (!recent?.title.trim()) return exp;
  return { ...exp, title: recent.title.trim() };
}

/**
 * Convert a single-position experience into a multi-position one without losing description lines.
 * Existing company-level description becomes the first (only) position's description.
 */
export function convertExperienceToMultiPosition(exp: ExperienceItem): ExperienceItem {
  if (exp.positions?.length) {
    return syncExperienceTitleFromPositions({
      ...exp,
      positions: sortPositionsReverseChronological(exp.positions),
      descriptionLines: undefined,
    });
  }

  const lines = nonEmptyLines(exp.descriptionLines ?? []);
  const position: ExperiencePosition = {
    title: exp.title.trim() || "Role",
    startDate: exp.startDate,
    endDate: exp.endDate,
    descriptionLines: lines.length ? lines : [""],
  };

  return {
    title: position.title,
    company: exp.company,
    location: exp.location,
    startDate: exp.startDate,
    endDate: exp.endDate,
    positions: [position],
  };
}

export function normalizeExperiencePosition(item: unknown): ExperiencePosition {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    title: str(row.title),
    startDate: str(row.startDate),
    endDate: str(row.endDate),
    descriptionLines: normalizeLines(row.descriptionLines),
  };
}

/**
 * Normalize an experience row for API/storage reads.
 * Preserves legacy single-position `descriptionLines` and optional nested `positions`.
 * Does not delete descriptions; when both exist, both are kept for read compatibility
 * (write validation rejects conflicting new records).
 */
export function normalizeExperience(item: unknown): ExperienceItem {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  const descriptionLines = Array.isArray(row.descriptionLines)
    ? normalizeLines(row.descriptionLines)
    : typeof row.description === "string" && row.description.trim()
      ? [str(row.description)]
      : [];

  const rawPositions = Array.isArray(row.positions) ? row.positions : undefined;
  const positions = rawPositions
    ? sortPositionsReverseChronological(rawPositions.map(normalizeExperiencePosition))
    : undefined;

  const base: ExperienceItem = {
    title: str(row.title),
    company: str(row.company),
    startDate: str(row.startDate),
    endDate: str(row.endDate),
    location: str(row.location),
  };

  if (positions?.length) {
    const withPositions: ExperienceItem = {
      ...base,
      positions,
      ...(descriptionLines.length ? { descriptionLines } : {}),
    };
    return syncExperienceTitleFromPositions(withPositions);
  }

  return {
    ...base,
    descriptionLines,
  };
}

function dateRangeValid(startDate: string, endDate: string): boolean {
  const start = experienceDateSortKey(startDate);
  const end = experienceDateSortKey(endDate);
  if (!startDate.trim() || !endDate.trim()) return false;
  if (start === 0 && !PRESENT_RE.test(startDate.trim())) {
    // Unparseable start — allow if non-empty (loose formats from users)
    return Boolean(startDate.trim() && endDate.trim());
  }
  if (end === 0 && !PRESENT_RE.test(endDate.trim())) {
    return Boolean(startDate.trim() && endDate.trim());
  }
  return start <= end;
}

function positionWithinCompanyPeriod(
  position: ExperiencePosition,
  companyStart: string,
  companyEnd: string
): boolean {
  const pStart = experienceDateSortKey(position.startDate);
  const pEnd = experienceDateSortKey(position.endDate);
  const cStart = experienceDateSortKey(companyStart);
  const cEnd = experienceDateSortKey(companyEnd);

  // If any side is unparseable (key 0 and not Present), skip strict bounds
  const startOk =
    cStart === 0 || pStart === 0 || pStart >= cStart;
  const endOk = cEnd === 0 || pEnd === 0 || pEnd <= cEnd;
  return startOk && endOk;
}

/**
 * Validate experience for create/update.
 * Requires either non-empty descriptionLines OR ≥1 valid position — not conflicting both.
 */
export function validateExperience(
  item: unknown,
  pathPrefix = "experience"
): ExperienceValidationIssue[] {
  const issues: ExperienceValidationIssue[] = [];
  const exp = normalizeExperience(item);
  const lines = nonEmptyLines(exp.descriptionLines ?? []);
  const positions = exp.positions ?? [];

  if (!exp.company.trim()) {
    issues.push({ path: `${pathPrefix}.company`, message: "Company is required" });
  }
  if (!exp.title.trim()) {
    issues.push({ path: `${pathPrefix}.title`, message: "Title is required" });
  }
  if (!exp.startDate.trim() || !exp.endDate.trim()) {
    issues.push({
      path: `${pathPrefix}.startDate`,
      message: "Company employment start and end dates are required",
    });
  } else if (!dateRangeValid(exp.startDate, exp.endDate)) {
    issues.push({
      path: `${pathPrefix}.endDate`,
      message: "Company end date must be on or after start date (Present allowed)",
    });
  }

  const hasLines = lines.length > 0;
  const hasPositions = positions.length > 0;

  if (!hasLines && !hasPositions) {
    issues.push({
      path: pathPrefix,
      message: "Experience must include descriptionLines or at least one position",
    });
  }

  if (hasLines && hasPositions) {
    issues.push({
      path: pathPrefix,
      message:
        "Do not set both company-level descriptionLines and positions; use positions for multi-role experiences",
    });
  }

  if (hasPositions) {
    positions.forEach((pos, i) => {
      const p = `${pathPrefix}.positions[${i}]`;
      if (!pos.title.trim()) {
        issues.push({ path: `${p}.title`, message: "Position title is required" });
      }
      if (!pos.startDate.trim() || !pos.endDate.trim()) {
        issues.push({
          path: `${p}.startDate`,
          message: "Position start and end dates are required",
        });
      } else if (!dateRangeValid(pos.startDate, pos.endDate)) {
        issues.push({
          path: `${p}.endDate`,
          message: "Position end date must be on or after start date (Present allowed)",
        });
      } else if (
        exp.startDate.trim() &&
        exp.endDate.trim() &&
        !positionWithinCompanyPeriod(pos, exp.startDate, exp.endDate)
      ) {
        issues.push({
          path: p,
          message: "Position dates must fall within the company employment period",
        });
      }
      if (!nonEmptyLines(pos.descriptionLines).length) {
        issues.push({
          path: `${p}.descriptionLines`,
          message: "Position descriptionLines must be non-empty",
        });
      }
    });

    const recent = mostRecentPosition(positions);
    if (recent && exp.title.trim() && recent.title.trim() !== exp.title.trim()) {
      issues.push({
        path: `${pathPrefix}.title`,
        message: "Experience title must match the most recent position title",
      });
    }
  }

  return issues;
}

export function validateResumeExperience(
  experience: unknown
): ExperienceValidationIssue[] {
  if (!Array.isArray(experience)) return [];
  return experience.flatMap((item, i) => validateExperience(item, `experience[${i}]`));
}

/** Normalize experience entries for persistence; throws Error with joined messages if invalid. */
export function sanitizeExperienceListForWrite(experience: unknown): ExperienceItem[] {
  if (experience === undefined) return [];
  if (!Array.isArray(experience)) {
    throw new Error("resume.experience must be an array");
  }
  const normalized = experience.map((item) => {
    const exp = normalizeExperience(item);
    if (exp.positions?.length) {
      return syncExperienceTitleFromPositions({
        ...exp,
        positions: sortPositionsReverseChronological(exp.positions),
        descriptionLines: undefined,
      });
    }
    return {
      ...exp,
      descriptionLines: exp.descriptionLines ?? [],
      positions: undefined,
    };
  });
  const issues = validateResumeExperience(normalized);
  if (issues.length) {
    throw new Error(issues.map((i) => `${i.path}: ${i.message}`).join("; "));
  }
  return normalized;
}

/** Returns a shallow-cloned resume object with sanitized experience, or throws. */
export function sanitizeResumeExperienceForWrite<T extends Record<string, unknown>>(
  resume: T
): T {
  const experience = sanitizeExperienceListForWrite(resume.experience);
  return { ...resume, experience };
}

/** Shape passed into Handlebars so legacy templates keep working. */
export type ExperienceTemplateItem = ExperienceItem & {
  description?: string;
  hasPositions?: boolean;
};

export function prepareExperienceForTemplate(exp: ExperienceItem): ExperienceTemplateItem {
  const positions = exp.positions?.length
    ? sortPositionsReverseChronological(exp.positions)
    : undefined;
  const lines = exp.descriptionLines ?? [];
  const hasPositions = Boolean(positions?.length);

  // Flatten positions for legacy templates that only render description / descriptionLines.
  const legacyLines = hasPositions
    ? positions!.flatMap((pos) => [
        `${pos.title} (${pos.startDate} – ${pos.endDate})`,
        ...nonEmptyLines(pos.descriptionLines),
      ])
    : lines;

  return {
    ...exp,
    ...(positions ? { positions } : {}),
    descriptionLines: legacyLines,
    description: legacyLines.join("\n"),
    hasPositions,
  };
}

export function prepareExperiencesForTemplate(
  experience: ExperienceItem[] | undefined
): ExperienceTemplateItem[] | undefined {
  if (!experience?.length) return experience;
  return experience.map(prepareExperienceForTemplate);
}
