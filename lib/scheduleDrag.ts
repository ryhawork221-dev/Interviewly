import type { UniqueIdentifier } from "@dnd-kit/core";

export const SCHEDULE_DELETE_BIN_ID = "schedule-delete-bin" as const;

export const SCHEDULE_DRAG_TYPE = "schedule-interview" as const;

export type ScheduleDragData = {
  type: typeof SCHEDULE_DRAG_TYPE;
  interviewId: string;
  applicationId: string;
};

export function scheduleItemDragId(interviewId: string): string {
  return `schedule-item:${interviewId}`;
}

export function calendarDayDropId(dayKey: string): string {
  return `calendar-day:${dayKey}`;
}

export function parseCalendarDayDropId(
  id: UniqueIdentifier | null | undefined
): string | null {
  if (id == null) return null;
  const raw = String(id);
  if (!raw.startsWith("calendar-day:")) return null;
  const dayKey = raw.slice("calendar-day:".length);
  return /^\d{4}-\d{2}-\d{2}$/.test(dayKey) ? dayKey : null;
}

export function isScheduleDragData(data: unknown): data is ScheduleDragData {
  if (!data || typeof data !== "object") return false;
  const d = data as Partial<ScheduleDragData>;
  return (
    d.type === SCHEDULE_DRAG_TYPE &&
    typeof d.interviewId === "string" &&
    d.interviewId.length > 0 &&
    typeof d.applicationId === "string" &&
    d.applicationId.length > 0
  );
}
