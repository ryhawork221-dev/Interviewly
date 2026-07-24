import {
  INTERVIEW_TAB_STATUSES,
  type InterviewWorkflowStatus,
} from "@/types";

export type InterviewCalendarViewport = "day" | "week" | "month";

export type InterviewCalendarSettings = {
  /** Statuses visible on the interviews calendar. */
  visibleStatuses: InterviewWorkflowStatus[];
  /** Period used when opening /interviews without URL params. */
  defaultViewport: InterviewCalendarViewport;
};

export const INTERVIEW_CALENDAR_SETTINGS_KEY = "interviewly.interviewCalendarSettings";

/** Default: all tab statuses except canceled & rescheduled; week view. */
export const DEFAULT_VISIBLE_STATUSES: InterviewWorkflowStatus[] =
  INTERVIEW_TAB_STATUSES.filter((s) => s !== "canceled" && s !== "rescheduled");

export const DEFAULT_INTERVIEW_CALENDAR_SETTINGS: InterviewCalendarSettings = {
  visibleStatuses: [...DEFAULT_VISIBLE_STATUSES],
  defaultViewport: "week",
};

function isViewport(value: unknown): value is InterviewCalendarViewport {
  return value === "day" || value === "week" || value === "month";
}

function sanitizeStatuses(raw: unknown): InterviewWorkflowStatus[] {
  const allowed = new Set<string>(INTERVIEW_TAB_STATUSES);
  if (!Array.isArray(raw)) return [...DEFAULT_VISIBLE_STATUSES];
  const next = raw
    .map((s) => String(s))
    .filter((s): s is InterviewWorkflowStatus => allowed.has(s));
  // Keep at least one status so the calendar is never empty by accident.
  return next.length > 0 ? next : [...DEFAULT_VISIBLE_STATUSES];
}

export function loadInterviewCalendarSettings(): InterviewCalendarSettings {
  if (typeof window === "undefined") {
    return {
      visibleStatuses: [...DEFAULT_INTERVIEW_CALENDAR_SETTINGS.visibleStatuses],
      defaultViewport: DEFAULT_INTERVIEW_CALENDAR_SETTINGS.defaultViewport,
    };
  }
  try {
    const raw = window.localStorage.getItem(INTERVIEW_CALENDAR_SETTINGS_KEY);
    if (!raw) {
      return {
        visibleStatuses: [...DEFAULT_INTERVIEW_CALENDAR_SETTINGS.visibleStatuses],
        defaultViewport: DEFAULT_INTERVIEW_CALENDAR_SETTINGS.defaultViewport,
      };
    }
    const parsed = JSON.parse(raw) as Partial<InterviewCalendarSettings>;
    return {
      visibleStatuses: sanitizeStatuses(parsed.visibleStatuses),
      defaultViewport: isViewport(parsed.defaultViewport)
        ? parsed.defaultViewport
        : DEFAULT_INTERVIEW_CALENDAR_SETTINGS.defaultViewport,
    };
  } catch {
    return {
      visibleStatuses: [...DEFAULT_INTERVIEW_CALENDAR_SETTINGS.visibleStatuses],
      defaultViewport: DEFAULT_INTERVIEW_CALENDAR_SETTINGS.defaultViewport,
    };
  }
}

export function saveInterviewCalendarSettings(settings: InterviewCalendarSettings): void {
  if (typeof window === "undefined") return;
  const payload: InterviewCalendarSettings = {
    visibleStatuses: sanitizeStatuses(settings.visibleStatuses),
    defaultViewport: isViewport(settings.defaultViewport)
      ? settings.defaultViewport
      : DEFAULT_INTERVIEW_CALENDAR_SETTINGS.defaultViewport,
  };
  window.localStorage.setItem(INTERVIEW_CALENDAR_SETTINGS_KEY, JSON.stringify(payload));
}
