"use client";

import { addMonths, startOfDay, subMonths } from "date-fns";
import { CalendarClock, CalendarPlus, ListTodo, Loader2Icon, Settings } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  InterviewCalendarTimeline,
  type TimelineInterviewRow,
  weekColumnDays,
} from "@/components/InterviewCalendarTimeline";
import { InterviewAvailabilityPanel } from "@/components/InterviewAvailabilityPanel";
import { InterviewCalendarSearch } from "@/components/InterviewCalendarSearch";
import { InterviewTasksPanel } from "@/components/InterviewTasksPanel";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { TaskViewDialog } from "@/components/TaskViewDialog";
import {
  InterviewSchedulePanel,
  ScheduleDragOverlayCard,
  type SchedulePanelRow,
} from "@/components/InterviewSchedulePanel";
import { InterviewCalendarSettingsDialog } from "@/components/InterviewCalendarSettingsDialog";
import { InterviewMonthGrid, monthGridDateRange } from "@/components/InterviewMonthGrid";
import { InterviewDescriptionSheet } from "@/components/InterviewDescriptionSheet";
import { InterviewRecordingsDialog } from "@/components/InterviewRecordingsDialog";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BubbleReactions } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import {
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
  type ScheduleQueueMode,
  type TaskStatus,
} from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  addDaysToDayKey,
  dayKeyToReferenceDate,
  formatDayKey,
  interviewDayKey,
  monthStartDayKey,
  startOfWeekDayKey,
  todayDayKey,
  toDayKey,
} from "@/lib/appTimezone";
import {
  dayKeysInRange,
  type AvailabilityDay,
} from "@/lib/interviewAvailability";
import {
  loadInterviewCalendarSettings,
  type InterviewCalendarSettings,
  type InterviewCalendarViewport,
} from "@/lib/interviewCalendarSettings";
import { interviewIntervieweeKey } from "@/lib/interviewMetrics";
import {
  intervieweeCheckboxClassNames,
  profileCheckboxStyle,
  resolveProfileColor,
} from "@/lib/profileTimelineColor";
import { resolveAvatarUrl } from "@/lib/avatar";
import { isInterviewPast, isInterviewStartInPast } from "@/lib/interviewScheduledAt";
import {
  defaultInterviewDurationMinutes,
  SCHEDULE_DROP_DURATION_MINUTES,
  clientPointToSlot,
} from "@/lib/interviewTimeline";
import {
  SCHEDULE_DELETE_BIN_ID,
  isScheduleDragData,
  parseCalendarDayDropId,
} from "@/lib/scheduleDrag";
import { toastPromise } from "@/lib/toast";
import { isAdminRole } from "@/lib/userRole";
import { toast } from "sonner";
import {
  deleteInterview as deleteInterviewApi,
  deleteTask,
  loadIntervieweeOptions,
  loadInterviews as loadInterviewsApi,
  loadProfileOptions,
  loadTask,
  loadTasks,
  loadTasksPendingCount,
  promotePastScheduledToWaitingFeedback,
  updateInterview,
  updateTask,
  type ProfileOption,
  type TaskRecord,
} from "@/lib/graphql/api";

/** Counted in the calendar period summary (actually conducted / on the books). */
const PERIOD_STATS_STATUSES = new Set<InterviewWorkflowStatus>([
  "scheduled",
  "waiting_feedback",
  "failed",
  "pass",
]);

function formatDurationHours(totalMinutes: number): string {
  const hours = Math.round((totalMinutes / 60) * 10) / 10;
  return `${hours}h`;
}
interface InterviewRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  status: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
  recordings?: string[] | null;
  applicationCreatedAt?: string;
  updatedAt: string;
}

type CalendarPanelView = InterviewCalendarViewport;

function isInterviewId(raw: string | null | undefined): raw is string {
  return Boolean(raw && /^[a-fA-F0-9]{24}$/.test(raw));
}

function isDayKey(raw: string | null | undefined): raw is string {
  return Boolean(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw));
}

function parseViewport(raw: string | null | undefined): CalendarPanelView {
  if (raw === "day" || raw === "week" || raw === "month") return raw;
  return loadInterviewCalendarSettings().defaultViewport;
}

function selectedDayFromRange(viewport: CalendarPanelView, from: string): Date {
  if (viewport === "month") {
    return dayKeyToReferenceDate(monthStartDayKey(addDaysToDayKey(from, 14)));
  }
  return dayKeyToReferenceDate(from);
}

function rangeForViewportAndDay(
  viewport: CalendarPanelView,
  day: Date
): { from: string; to: string } {
  const key = toDayKey(day);
  if (viewport === "day") return { from: key, to: key };
  if (viewport === "week") {
    const start = startOfWeekDayKey(key);
    return { from: start, to: addDaysToDayKey(start, 6) };
  }
  const r = monthGridDateRange(day);
  return { from: r.dateFrom, to: r.dateTo };
}

/** API query window — day view loads the full week so sidebar counts stay populated. */
function queryRangeForViewport(
  viewport: CalendarPanelView,
  dateFrom: string,
  dateTo: string
): { dateFrom: string; dateTo: string } {
  if (viewport === "day") {
    const start = startOfWeekDayKey(dateFrom);
    return { dateFrom: start, dateTo: addDaysToDayKey(start, 6) };
  }
  return { dateFrom, dateTo };
}

function InterviewSideCalendar({
  selectedDay,
  onSelectDay,
  countsByDayKey,
}: {
  selectedDay: Date | null;
  onSelectDay: (day: Date) => void;
  countsByDayKey: Map<string, number>;
}) {
  const [month, setMonth] = useState<Date>(
    () => selectedDay ?? dayKeyToReferenceDate(todayDayKey())
  );

  useEffect(() => {
    if (selectedDay) setMonth(selectedDay);
  }, [selectedDay]);

  return (
    <Calendar
      mode="single"
      selected={selectedDay ?? undefined}
      onSelect={(date) => {
        if (date) onSelectDay(date);
      }}
      month={month}
      onMonthChange={setMonth}
      className="w-full p-0 [--cell-size:--spacing(8)]"
      components={{
        DayButton: ({ children, day, modifiers, ...props }) => {
          const count = countsByDayKey.get(toDayKey(day.date)) ?? 0;
          return (
            <CalendarDayButton day={day} modifiers={modifiers} {...props}>
              {children}
              {count > 0 && !modifiers.selected && !modifiers.today ? (
                <span
                  className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"
                  aria-hidden
                />
              ) : null}
            </CalendarDayButton>
          );
        },
      }}
    />
  );
}

function filterItemInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function CalendarFilterSection({
  title,
  items,
  hiddenIds,
  onToggle,
  onSetAllChecked,
  colorForId,
  styleForId,
  defaultOpen = true,
}: {
  title: string;
  items: {
    id: string;
    name: string;
    href?: string;
    count?: number;
    avatar?: string | null;
  }[];
  hiddenIds: Set<string>;
  onToggle: (id: string) => void;
  onSetAllChecked: (checked: boolean) => void;
  colorForId?: (id: string) => string;
  styleForId?: (id: string) => CSSProperties | undefined;
  defaultOpen?: boolean;
}) {
  const checkedCount = items.reduce(
    (count, item) => count + (hiddenIds.has(item.id) ? 0 : 1),
    0,
  );
  const allChecked = items.length > 0 && checkedCount === items.length;
  const indeterminate = checkedCount > 0 && checkedCount < items.length;

  return (
    <Collapsible defaultOpen={defaultOpen} className="border-t border-border pt-2">
      <div className="flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-muted">
        <Checkbox
          checked={allChecked}
          indeterminate={indeterminate}
          disabled={items.length === 0}
          aria-label={allChecked ? `Uncheck all ${title}` : `Check all ${title}`}
          onCheckedChange={(checked) => onSetAllChecked(checked === true)}
          className={cn(
            "border-2",
            allChecked || indeterminate
              ? "border-primary bg-primary"
              : "border-border bg-transparent",
          )}
        />
        <CollapsibleTrigger
          className="group flex h-auto min-w-0 flex-1 items-center justify-between text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
        <span>{title}</span>
        <svg
          className="h-4 w-4 -rotate-90 text-muted-foreground transition-transform group-data-panel-open:rotate-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <ul className="mt-0.5 space-y-0.5">
          {items.length === 0 ? (
            <li className="px-1 py-1 text-xs text-muted-foreground">None</li>
          ) : (
            items.map((item) => {
              const checked = !hiddenIds.has(item.id);
              const color = colorForId?.(item.id);
              const colorStyle = styleForId?.(item.id);
              const href = item.href?.trim();
              const externalHref = href
                ? /^(https?:|mailto:)/i.test(href)
                  ? href
                  : `https://${href}`
                : null;
              const countLabel =
                item.count
                  ? `${item.count} interview${item.count === 1 ? "" : "s"}`
                  : null;
              return (
                <li key={item.id}>
                  <div className="flex items-center gap-0.5 rounded-md hover:bg-muted">
                    <Label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 py-1 text-sm font-normal text-foreground">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => onToggle(item.id)}
                        className={cn(
                          "border-2",
                          checked
                            ? color ?? "border-primary bg-primary"
                            : "border-border bg-transparent",
                        )}
                        style={checked ? colorStyle : undefined}
                      />
                      <span className="min-w-0 truncate">{item.name}</span>
                    </Label>
                    {typeof item.count === "number" ? (
                      <span
                        className="min-w-4 shrink-0 px-0.5 text-right text-xs font-medium tabular-nums text-foreground"
                        title={countLabel ?? undefined}
                        aria-label={countLabel ?? undefined}
                      >
                        {item.count > 0 ? item.count : null}
                      </span>
                    ) : null}
                    {"avatar" in item ? (
                      <Avatar className="ml-1.5 mr-0.5 size-5 border-0">
                        <AvatarImage src={resolveAvatarUrl(item.avatar)} alt="" />
                        <AvatarFallback className="text-[9px]">
                          {filterItemInitials(item.name)}
                        </AvatarFallback>
                      </Avatar>
                    ) : null}
                    {externalHref ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="mr-0.5 text-muted-foreground hover:text-primary"
                        render={
                          <a
                            href={externalHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${item.name} profile`}
                            title="Open profile"
                            onClick={(e) => e.stopPropagation()}
                          />
                        }
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M15 3h6v6" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M10 14L21 3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function InterviewsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = sessionStatus === "authenticated" && isAdminRole(session?.user?.role);
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [historyByApplication, setHistoryByApplication] = useState<
    Record<string, ApplicationInterviewListRow[]>
  >({});
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [interviewees, setInterviewees] = useState<
    { _id: string; name: string; avatar?: string | null }[]
  >([]);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const fetchGenRef = useRef(0);

  const paramViewport = searchParams.get("viewport");
  const paramFrom = searchParams.get("from");
  const paramTo = searchParams.get("to");
  const urlReady =
    (paramViewport === "day" || paramViewport === "week" || paramViewport === "month") &&
    isDayKey(paramFrom) &&
    isDayKey(paramTo) &&
    paramFrom <= paramTo;

  const calendarView = parseViewport(paramViewport);

  const fetchRange = useMemo(() => {
    if (urlReady && isDayKey(paramFrom) && isDayKey(paramTo)) {
      return { dateFrom: paramFrom, dateTo: paramTo };
    }
    const viewport = loadInterviewCalendarSettings().defaultViewport;
    const r = rangeForViewportAndDay(viewport, dayKeyToReferenceDate(todayDayKey()));
    return { dateFrom: r.from, dateTo: r.to };
  }, [urlReady, paramFrom, paramTo]);

  const queryRange = useMemo(
    () => queryRangeForViewport(calendarView, fetchRange.dateFrom, fetchRange.dateTo),
    [calendarView, fetchRange.dateFrom, fetchRange.dateTo]
  );

  const [selectedDay, setSelectedDay] = useState<Date>(() => {
    if (isDayKey(paramFrom)) return selectedDayFromRange(calendarView, paramFrom);
    return dayKeyToReferenceDate(todayDayKey());
  });
  const [hiddenIntervieweeIds, setHiddenIntervieweeIds] = useState<Set<string>>(() => new Set());
  const [hiddenProfileIds, setHiddenProfileIds] = useState<Set<string>>(() => new Set());
  const [visibleStatuses, setVisibleStatuses] = useState<Set<InterviewWorkflowStatus>>(
    () => new Set(loadInterviewCalendarSettings().visibleStatuses)
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidePanel, setSidePanelState] = useState<"availability" | "schedule" | "tasks" | null>(
    () =>
      searchParams.get("tasks") === "1" || isInterviewId(searchParams.get("task"))
        ? "tasks"
        : searchParams.get("schedule") === "1"
          ? "schedule"
          : null
  );
  const [availabilityDays, setAvailabilityDays] = useState<AvailabilityDay[]>([]);
  const [availabilityEditing, setAvailabilityEditing] = useState(false);
  const [scheduleRows, setScheduleRows] = useState<SchedulePanelRow[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [taskStatus, setTaskStatus] = useState<TaskStatus>("pending");
  const [taskRows, setTaskRows] = useState<TaskRecord[]>([]);
  const [taskLoading, setTaskLoading] = useState(false);
  const [pendingTaskCount, setPendingTaskCount] = useState(0);
  const [taskListVersion, setTaskListVersion] = useState(0);
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [createTaskApplicationId, setCreateTaskApplicationId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<TaskRecord | null>(null);
  const [viewTask, setViewTask] = useState<TaskRecord | null>(null);
  const viewTaskIdRef = useRef<string | null>(null);
  viewTaskIdRef.current = viewTask?._id ?? null;
  const consumedTaskLinkRef = useRef<string | null>(null);
  const [activeScheduleDragId, setActiveScheduleDragId] = useState<string | null>(
    null
  );
  const [scheduleDropBlocked, setScheduleDropBlocked] = useState(false);
  const scheduleDragPointerRef = useRef<{ x: number; y: number } | null>(null);
  const stopSchedulePointerTrackingRef = useRef<(() => void) | null>(null);

  const stopSchedulePointerTracking = useCallback(() => {
    stopSchedulePointerTrackingRef.current?.();
    stopSchedulePointerTrackingRef.current = null;
  }, []);

  useEffect(() => () => stopSchedulePointerTracking(), [stopSchedulePointerTracking]);

  const [pendingPlacementIds, setPendingPlacementIds] = useState<Set<string>>(
    () => new Set()
  );
  const pendingPlacementIdsRef = useRef(pendingPlacementIds);
  pendingPlacementIdsRef.current = pendingPlacementIds;
  const [placementHoverId, setPlacementHoverId] = useState<string | null>(null);
  const [placementMovingId, setPlacementMovingId] = useState<string | null>(null);
  const [placementConfirmingId, setPlacementConfirmingId] = useState<string | null>(
    null
  );
  /** After history → calendar jump, focus this slot button once load finishes. */
  const pendingFocusSlotIdRef = useRef<string | null>(null);
  // Click opens the overlay immediately. `undefined` means follow the URL;
  // a string or null is the value still waiting to be written to the query.
  const recordingIntentRef = useRef<string | null | undefined>(undefined);
  const descriptionIntentRef = useRef<string | null | undefined>(undefined);
  const taskIntentRef = useRef<string | null | undefined>(undefined);
  const overlayUrlRef = useRef<string | null>(null);
  const [recordingOpenId, setRecordingOpenId] = useState<string | null>(() =>
    searchParams.get("recording")
  );
  const recordingOpenIdRef = useRef(recordingOpenId);
  recordingOpenIdRef.current = recordingOpenId;
  const [descriptionOpenId, setDescriptionOpenId] = useState<string | null>(() =>
    searchParams.get("description")
  );
  const descriptionOpenIdRef = useRef(descriptionOpenId);
  descriptionOpenIdRef.current = descriptionOpenId;
  const [taskOpenId, setTaskOpenId] = useState<string | null>(() => searchParams.get("task"));
  const taskOpenIdRef = useRef(taskOpenId);
  taskOpenIdRef.current = taskOpenId;
  const availabilityOpen = sidePanel === "availability";
  const scheduleOpen = sidePanel === "schedule";
  const tasksOpen = sidePanel === "tasks";
  const sidePanelOpen = sidePanel != null;

  const handleAvailabilityDaysChange = useCallback((days: AvailabilityDay[]) => {
    setAvailabilityDays(days);
  }, []);

  const buildCalendarParams = useCallback(
    (opts: {
      viewport: CalendarPanelView;
      from: string;
      to: string;
      schedule?: boolean;
      tasks?: boolean;
      recording?: string | null;
      description?: string | null;
      task?: string | null;
    }) => {
      const next = new URLSearchParams();
      next.set("viewport", opts.viewport);
      next.set("from", opts.from);
      next.set("to", opts.to);
      if (opts.schedule) next.set("schedule", "1");
      if (opts.tasks) next.set("tasks", "1");
      const pendingRecording = recordingIntentRef.current;
      const recording =
        opts.recording !== undefined
          ? opts.recording
          : pendingRecording !== undefined
            ? pendingRecording
            : recordingOpenIdRef.current ?? searchParams.get("recording");
      if (isInterviewId(recording)) next.set("recording", recording);
      const pendingDescription = descriptionIntentRef.current;
      const description =
        opts.description !== undefined
          ? opts.description
          : pendingDescription !== undefined
            ? pendingDescription
            : descriptionOpenIdRef.current ?? searchParams.get("description");
      if (isInterviewId(description)) next.set("description", description);
      const pendingTask = taskIntentRef.current;
      const task =
        opts.task !== undefined
          ? opts.task
          : pendingTask !== undefined
            ? pendingTask
            : taskOpenIdRef.current ?? searchParams.get("task");
      if (isInterviewId(task)) next.set("task", task);
      return next;
    },
    [searchParams]
  );

  const syncSidePanelUrl = useCallback(
    (panel: "availability" | "schedule" | "tasks" | null) => {
      if (!urlReady) return;
      const schedule = panel === "schedule";
      const tasks = panel === "tasks";
      if (
        (searchParams.get("schedule") === "1") === schedule &&
        (searchParams.get("tasks") === "1") === tasks
      ) {
        return;
      }
      const next = buildCalendarParams({
        viewport: calendarView,
        from: fetchRange.dateFrom,
        to: fetchRange.dateTo,
        schedule,
        tasks,
      });
      router.replace(`/interviews?${next.toString()}`, { scroll: false });
    },
    [
      urlReady,
      searchParams,
      buildCalendarParams,
      calendarView,
      fetchRange.dateFrom,
      fetchRange.dateTo,
      router,
    ]
  );

  const setSidePanel = useCallback(
    (panel: "availability" | "schedule" | "tasks" | null) => {
      setSidePanelState(panel);
      if (panel !== "availability") {
        setAvailabilityDays([]);
        setAvailabilityEditing(false);
      }
      syncSidePanelUrl(panel);
    },
    [syncSidePanelUrl]
  );

  const closeSidePanel = useCallback(() => {
    setSidePanel(null);
  }, [setSidePanel]);

  const recordingRow = useMemo(
    () => interviews.find((row) => row._id === recordingOpenId) ?? null,
    [interviews, recordingOpenId]
  );
  const descriptionRow = useMemo(
    () => interviews.find((row) => row._id === descriptionOpenId) ?? null,
    [interviews, descriptionOpenId]
  );

  const setRecordingParam = useCallback((id: string | null) => {
    recordingIntentRef.current = id;
    recordingOpenIdRef.current = id;
    setRecordingOpenId(id);
    if (id) {
      descriptionIntentRef.current = null;
      descriptionOpenIdRef.current = null;
      setDescriptionOpenId(null);
    }
  }, []);

  const setTaskParam = useCallback((id: string | null) => {
    taskIntentRef.current = id;
    taskOpenIdRef.current = id;
    setTaskOpenId(id);
  }, []);

  const setDescriptionParam = useCallback((id: string | null) => {
    descriptionIntentRef.current = id;
    descriptionOpenIdRef.current = id;
    setDescriptionOpenId(id);
    if (id) {
      recordingIntentRef.current = null;
      recordingOpenIdRef.current = null;
      setRecordingOpenId(null);
    }
  }, []);

  // Write ?recording= / ?description= after the overlay is already open.
  // router.replace waits on a server round trip, so the overlay must not wait
  // for search params.
  useEffect(() => {
    if (!urlReady) return;
    const recordingIntent = recordingIntentRef.current;
    const descriptionIntent = descriptionIntentRef.current;
    const taskIntent = taskIntentRef.current;
    const urlRecording = searchParams.get("recording") ?? null;
    const urlDescription = searchParams.get("description") ?? null;
    const urlTask = searchParams.get("task") ?? null;
    const currentQs = searchParams.toString();
    if (
      recordingIntent === undefined &&
      descriptionIntent === undefined &&
      taskIntent === undefined
    ) {
      if (overlayUrlRef.current != null && currentQs !== overlayUrlRef.current) return;
      if (urlRecording !== recordingOpenIdRef.current) setRecordingOpenId(urlRecording);
      if (urlDescription !== descriptionOpenIdRef.current) setDescriptionOpenId(urlDescription);
      if (urlTask !== taskOpenIdRef.current) setTaskOpenId(urlTask);
      return;
    }
    const recording =
      recordingIntent !== undefined
        ? recordingIntent
        : recordingOpenIdRef.current ?? urlRecording;
    const description =
      descriptionIntent !== undefined
        ? descriptionIntent
        : descriptionOpenIdRef.current ?? urlDescription;
    const task =
      taskIntent !== undefined ? taskIntent : taskOpenIdRef.current ?? urlTask;
    if (urlRecording === recording && urlDescription === description && urlTask === task) {
      recordingIntentRef.current = undefined;
      descriptionIntentRef.current = undefined;
      taskIntentRef.current = undefined;
      overlayUrlRef.current = currentQs;
      return;
    }
    const next = buildCalendarParams({
      viewport: calendarView,
      from: fetchRange.dateFrom,
      to: fetchRange.dateTo,
      schedule: scheduleOpen,
      tasks: tasksOpen,
      recording,
      description,
      task,
    });
    const qs = next.toString();
    if (qs === currentQs) {
      recordingIntentRef.current = undefined;
      descriptionIntentRef.current = undefined;
      taskIntentRef.current = undefined;
      overlayUrlRef.current = qs;
      return;
    }
    overlayUrlRef.current = qs;
    router.replace(`/interviews?${qs}`, { scroll: false });
  }, [
    urlReady,
    searchParams,
    recordingOpenId,
    descriptionOpenId,
    taskOpenId,
    buildCalendarParams,
    calendarView,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    scheduleOpen,
    tasksOpen,
    router,
  ]);

  // Deep links: tasks panel wins over the schedule queue when both are set.
  useEffect(() => {
    if (searchParams.get("tasks") === "1") {
      setSidePanelState("tasks");
      setAvailabilityDays([]);
      setAvailabilityEditing(false);
      return;
    }
    if (searchParams.get("schedule") === "1") {
      setSidePanelState("schedule");
      setAvailabilityDays([]);
      setAvailabilityEditing(false);
    }
  }, [searchParams]);

  // Fill missing/invalid URL params once (default period from saved settings).
  useEffect(() => {
    if (urlReady) return;
    const viewport = loadInterviewCalendarSettings().defaultViewport;
    const today = todayDayKey();
    const r = rangeForViewportAndDay(viewport, dayKeyToReferenceDate(today));
    const params = buildCalendarParams({
      viewport,
      from: r.from,
      to: r.to,
      schedule: searchParams.get("schedule") === "1",
      tasks: searchParams.get("tasks") === "1",
    });
    router.replace(`/interviews?${params.toString()}`, { scroll: false });
  }, [urlReady, router, buildCalendarParams, searchParams]);

  const navigateCalendar = useCallback(
    (viewport: CalendarPanelView, day: Date) => {
      const r = rangeForViewportAndDay(viewport, day);
      setSelectedDay(day);
      const next = buildCalendarParams({
        viewport,
        from: r.from,
        to: r.to,
        schedule: scheduleOpen,
        tasks: tasksOpen,
      });
      const qs = next.toString();
      if (
        searchParams.get("viewport") === viewport &&
        searchParams.get("from") === r.from &&
        searchParams.get("to") === r.to &&
        (searchParams.get("schedule") === "1") === scheduleOpen &&
        (searchParams.get("tasks") === "1") === tasksOpen
      ) {
        return;
      }
      router.replace(`/interviews?${qs}`, { scroll: false });
    },
    [router, searchParams, buildCalendarParams, scheduleOpen, tasksOpen]
  );

  const recordingLocatedRef = useRef<string | null>(null);
  const recordingLookupRef = useRef<string | null>(null);

  // Open a past interview from ?recording=, including links outside the current range.
  useEffect(() => {
    if (!urlReady || slotsLoading) return;
    const id = searchParams.get("recording");
    if (!id) {
      recordingLocatedRef.current = null;
      recordingLookupRef.current = null;
      return;
    }
    if (!isInterviewId(id)) {
      setRecordingParam(null);
      return;
    }
    const row = interviews.find((item) => item._id === id);
    if (row) {
      recordingLocatedRef.current = id;
      if (!isInterviewPast(row.interview)) setRecordingParam(null);
      return;
    }
    if (recordingLocatedRef.current === id) {
      setRecordingParam(null);
      return;
    }
    if (recordingLookupRef.current === id) return;
    recordingLookupRef.current = id;
    let cancelled = false;
    void loadInterviewsApi({ interviewsTab: true, page: 1, pageSize: 1, id })
      .then((data) => {
        if (cancelled) return;
        const found = (data.interviews?.[0] ?? null) as unknown as InterviewRow | null;
        const day = interviewDayKey(found?.interview?.date);
        if (!found || !day || !isInterviewPast(found.interview)) {
          setRecordingParam(null);
          return;
        }
        const target = dayKeyToReferenceDate(day);
        const range = rangeForViewportAndDay(calendarView, target);
        if (range.from === fetchRange.dateFrom && range.to === fetchRange.dateTo) {
          setRecordingParam(null);
          return;
        }
        navigateCalendar(calendarView, target);
      })
      .catch(() => {
        if (!cancelled) setRecordingParam(null);
      });
    return () => {
      cancelled = true;
      if (recordingLookupRef.current === id) recordingLookupRef.current = null;
    };
  }, [
    urlReady,
    slotsLoading,
    searchParams,
    interviews,
    calendarView,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    navigateCalendar,
    setRecordingParam,
  ]);

  const descriptionLocatedRef = useRef<string | null>(null);
  const descriptionLookupRef = useRef<string | null>(null);

  // Open an upcoming interview from ?description=, including links outside the current range.
  useEffect(() => {
    if (!urlReady || slotsLoading) return;
    const id = searchParams.get("description");
    if (!id) {
      descriptionLocatedRef.current = null;
      descriptionLookupRef.current = null;
      return;
    }
    if (!isInterviewId(id)) {
      setDescriptionParam(null);
      return;
    }
    const row = interviews.find((item) => item._id === id);
    if (row) {
      descriptionLocatedRef.current = id;
      if (isInterviewPast(row.interview)) setDescriptionParam(null);
      return;
    }
    if (descriptionLocatedRef.current === id) {
      setDescriptionParam(null);
      return;
    }
    if (descriptionLookupRef.current === id) return;
    descriptionLookupRef.current = id;
    let cancelled = false;
    void loadInterviewsApi({ interviewsTab: true, page: 1, pageSize: 1, id })
      .then((data) => {
        if (cancelled) return;
        const found = (data.interviews?.[0] ?? null) as unknown as InterviewRow | null;
        const day = interviewDayKey(found?.interview?.date);
        if (!found || !day || isInterviewPast(found.interview)) {
          setDescriptionParam(null);
          return;
        }
        const target = dayKeyToReferenceDate(day);
        const range = rangeForViewportAndDay(calendarView, target);
        if (range.from === fetchRange.dateFrom && range.to === fetchRange.dateTo) {
          setDescriptionParam(null);
          return;
        }
        navigateCalendar(calendarView, target);
      })
      .catch(() => {
        if (!cancelled) setDescriptionParam(null);
      });
    return () => {
      cancelled = true;
      if (descriptionLookupRef.current === id) descriptionLookupRef.current = null;
    };
  }, [
    urlReady,
    slotsLoading,
    searchParams,
    interviews,
    calendarView,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    navigateCalendar,
    setDescriptionParam,
  ]);

  // Back/forward / URL range change: keep selectedDay inside the visible range.
  useEffect(() => {
    if (!urlReady) return;
    setSelectedDay((prev) => {
      const key = toDayKey(prev);
      if (key >= fetchRange.dateFrom && key <= fetchRange.dateTo) return prev;
      return selectedDayFromRange(calendarView, fetchRange.dateFrom);
    });
  }, [urlReady, fetchRange.dateFrom, fetchRange.dateTo, calendarView]);

  const viewWeekStart = useMemo(
    () => dayKeyToReferenceDate(startOfWeekDayKey(fetchRange.dateFrom)),
    [fetchRange.dateFrom]
  );

  const weekRange = fetchRange;

  const loadInterviews = useCallback(
    (opts?: { dateFrom?: string; dateTo?: string }) => {
      const dateFrom = opts?.dateFrom ?? queryRange.dateFrom;
      const dateTo = opts?.dateTo ?? queryRange.dateTo;
      const gen = ++fetchGenRef.current;
      setSlotsLoading(true);

      return loadInterviewsApi({
        interviewsTab: true,
        pageSize: 5000,
        page: 1,
        dateFrom,
        dateTo,
      })
        .then((data) => {
          if (gen !== fetchGenRef.current) return;
          const rows = (data.interviews ?? []) as unknown as InterviewRow[];
          setInterviews((prev) => {
            const pending = prev.filter((r) =>
              pendingPlacementIdsRef.current.has(r._id)
            );
            if (pending.length === 0) return rows;
            const ids = new Set(rows.map((r) => r._id));
            return [...rows, ...pending.filter((p) => !ids.has(p._id))];
          });
          setSlotsLoading(false);

          const appIds = [
            ...new Set(
              rows
                .map((r) => r.associatedApplication)
                .filter((id): id is string => Boolean(id))
            ),
          ];
          if (appIds.length === 0) {
            setHistoryByApplication({});
            return;
          }

          void loadInterviewsApi({
            applicationIds: appIds,
            pageSize: 5000,
            page: 1,
          })
            .then((historyData) => {
              if (gen !== fetchGenRef.current) return;
              const historyRows =
                (historyData.interviews ?? []) as unknown as ApplicationInterviewListRow[];
              const byApp: Record<string, ApplicationInterviewListRow[]> = {};
              for (const row of historyRows) {
                const appId = row.associatedApplication;
                if (!appId) continue;
                (byApp[appId] ??= []).push(row);
              }
              setHistoryByApplication(byApp);
            })
            .catch(() => {
              if (gen !== fetchGenRef.current) return;
              setHistoryByApplication({});
            });
        })
        .catch(() => {
          if (gen !== fetchGenRef.current) return;
          setInterviews([]);
          setHistoryByApplication({});
          setSlotsLoading(false);
        })
        .then(() => {
          void promotePastScheduledToWaitingFeedback().catch(() => { });
        });
    },
    [queryRange.dateFrom, queryRange.dateTo]
  );

  useEffect(() => {
    if (!urlReady) return;
    void loadInterviews({
      dateFrom: queryRange.dateFrom,
      dateTo: queryRange.dateTo,
    });
  }, [loadInterviews, queryRange.dateFrom, queryRange.dateTo, urlReady]);

  const loadScheduleRows = useCallback((opts?: { silent?: boolean }) => {
    if (!opts?.silent) setScheduleLoading(true);
    return loadInterviewsApi({ scheduleOnly: true, pageSize: 100, page: 1 })
      .then((data) => {
        setScheduleRows((data.interviews ?? []) as unknown as SchedulePanelRow[]);
      })
      .catch(() => setScheduleRows([]))
      .finally(() => {
        if (!opts?.silent) setScheduleLoading(false);
      });
  }, []);

  useEffect(() => {
    void loadScheduleRows();
  }, [loadScheduleRows]);

  useEffect(() => {
    if (!scheduleOpen) return;
    void loadScheduleRows({ silent: true });
  }, [scheduleOpen, loadScheduleRows]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      loadTasksPendingCount()
        .then((count) => {
          if (!cancelled) setPendingTaskCount(typeof count === "number" ? count : 0);
        })
        .catch(() => {
          if (!cancelled) setPendingTaskCount(0);
        });
    };
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [taskListVersion]);

  useEffect(() => {
    if (!tasksOpen) return;
    let cancelled = false;
    setTaskLoading(true);
    loadTasks({ page: 1, pageSize: 100, statuses: [taskStatus] })
      .then((data) => {
        if (!cancelled) setTaskRows(data.tasks ?? []);
      })
      .catch(() => {
        if (!cancelled) setTaskRows([]);
      })
      .finally(() => {
        if (!cancelled) setTaskLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tasksOpen, taskStatus, taskListVersion]);

  useEffect(() => {
    const creating = searchParams.get("new") === "1";
    const linkedTaskId = searchParams.get("view")?.trim() ?? "";
    if (!creating && !isInterviewId(linkedTaskId)) return;
    const marker = searchParams.toString();
    if (consumedTaskLinkRef.current === marker) return;
    consumedTaskLinkRef.current = marker;
    setSidePanelState("tasks");
    setAvailabilityDays([]);
    setAvailabilityEditing(false);
    if (creating) {
      setEditTask(null);
      setCreateTaskOpen(true);
      setCreateTaskApplicationId(searchParams.get("applicationId"));
    }
    if (isInterviewId(linkedTaskId)) {
      taskIntentRef.current = linkedTaskId;
      taskOpenIdRef.current = linkedTaskId;
      setTaskOpenId(linkedTaskId);
    }
    if (!urlReady) return;
    const next = buildCalendarParams({
      viewport: calendarView,
      from: fetchRange.dateFrom,
      to: fetchRange.dateTo,
      schedule: false,
      tasks: true,
    });
    const qs = next.toString();
    if (qs === searchParams.toString()) return;
    router.replace(`/interviews?${qs}`, { scroll: false });
  }, [
    searchParams,
    urlReady,
    buildCalendarParams,
    calendarView,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    router,
  ]);

  useEffect(() => {
    if (!isInterviewId(taskOpenId)) {
      if (viewTaskIdRef.current) setViewTask(null);
      return;
    }
    if (viewTaskIdRef.current === taskOpenId) return;
    let cancelled = false;
    loadTask(taskOpenId)
      .then((task) => {
        if (cancelled) return;
        if (task) setViewTask(task);
        else setTaskParam(null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [taskOpenId, setTaskParam]);

  useEffect(() => {
    loadProfileOptions()
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, []);

  useEffect(() => {
    loadIntervieweeOptions()
      .then((data) => {
        if (Array.isArray(data)) setInterviewees(data);
        else setInterviewees([]);
      })
      .catch(() => setInterviewees([]));
  }, []);

  const profileMap = Object.fromEntries(profiles.map((p) => [p._id, p.profileName || p._id]));
  const profileDetailLinks = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p._id, p.detailLink ?? ""])),
    [profiles]
  );
  const profileColors = useMemo(
    () =>
      Object.fromEntries(
        profiles.map((p) => [p._id, resolveProfileColor(p._id, p.color)]),
      ),
    [profiles],
  );
  const intervieweeMap = Object.fromEntries(interviewees.map((p) => [p._id, p.name || p._id]));
  const avatarMap = useMemo(
    () =>
      Object.fromEntries(
        interviewees.map((p) => [p._id, p.avatar ?? null] as const)
      ),
    [interviewees]
  );

  const whoLabel = useCallback((iv: InterviewDetails | null | undefined): string => {
    if (!iv) return "—";
    if (iv.intervieweeId && intervieweeMap[iv.intervieweeId]) return intervieweeMap[iv.intervieweeId];
    if (iv.who?.trim()) return iv.who.trim();
    return "—";
  }, [intervieweeMap]);

  const rangeInterviewCounts = useMemo(() => {
    const byInterviewee = new Map<string, number>();
    const byProfile = new Map<string, number>();
    for (const row of interviews) {
      if (!visibleStatuses.has(row.status)) continue;
      const day = interviewDayKey(row.interview?.date);
      if (!day || day < fetchRange.dateFrom || day > fetchRange.dateTo) continue;
      const intervieweeKey = interviewIntervieweeKey(row.interview ?? undefined);
      if (intervieweeKey) {
        byInterviewee.set(intervieweeKey, (byInterviewee.get(intervieweeKey) ?? 0) + 1);
      }
      if (row.associatedProfile) {
        byProfile.set(
          row.associatedProfile,
          (byProfile.get(row.associatedProfile) ?? 0) + 1,
        );
      }
    }
    return { byInterviewee, byProfile };
  }, [interviews, visibleStatuses, fetchRange.dateFrom, fetchRange.dateTo]);

  const intervieweeFilterItems = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of interviewees) {
      map.set(p._id, p.name?.trim() || p._id);
    }
    for (const row of interviews) {
      const key = interviewIntervieweeKey(row.interview ?? undefined);
      if (!key || map.has(key)) continue;
      const label = whoLabel(row.interview);
      map.set(key, label !== "—" ? label : key);
    }
    return [...map.entries()]
      .map(([id, name]) => ({
        id,
        name,
        count: rangeInterviewCounts.byInterviewee.get(id) ?? 0,
        avatar: avatarMap[id] ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [interviewees, interviews, whoLabel, rangeInterviewCounts, avatarMap]);

  const profileFilterItems = useMemo(() => {
    const ids = new Set<string>();
    for (const row of interviews) {
      if (row.associatedProfile) ids.add(row.associatedProfile);
    }
    for (const p of profiles) ids.add(p._id);
    return [...ids]
      .map((id) => ({
        id,
        name: profileMap[id] || id,
        href: profileDetailLinks[id] || undefined,
        count: rangeInterviewCounts.byProfile.get(id) ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [interviews, profiles, profileMap, profileDetailLinks, rangeInterviewCounts]);

  const toggleHiddenInterviewee = useCallback((id: string) => {
    setHiddenIntervieweeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleHiddenProfile = useCallback((id: string) => {
    setHiddenProfileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setAllIntervieweesChecked = useCallback((checked: boolean) => {
    setHiddenIntervieweeIds(
      checked ? new Set() : new Set(intervieweeFilterItems.map((item) => item.id)),
    );
  }, [intervieweeFilterItems]);

  const setAllProfilesChecked = useCallback((checked: boolean) => {
    setHiddenProfileIds(
      checked ? new Set() : new Set(profileFilterItems.map((item) => item.id)),
    );
  }, [profileFilterItems]);

  const availabilityInterviews = useMemo(
    () => interviews.filter((row) => !hiddenProfileIds.has(row.associatedProfile)),
    [interviews, hiddenProfileIds],
  );

  const listFilteredInterviews = useMemo(() => {
    return interviews.filter((row) => {
      const isPendingPlacement = pendingPlacementIds.has(row._id);
      if (!isPendingPlacement && !visibleStatuses.has(row.status)) return false;
      const intervieweeKey = interviewIntervieweeKey(row.interview ?? undefined);
      if (intervieweeKey && hiddenIntervieweeIds.has(intervieweeKey)) return false;
      if (hiddenProfileIds.has(row.associatedProfile)) return false;
      return true;
    });
  }, [
    interviews,
    hiddenIntervieweeIds,
    hiddenProfileIds,
    visibleStatuses,
    pendingPlacementIds,
  ]);

  const handleSettingsSaved = useCallback((settings: InterviewCalendarSettings) => {
    setVisibleStatuses(new Set(settings.visibleStatuses));
  }, []);

  const countsByDayKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of listFilteredInterviews) {
      const k = interviewDayKey(row.interview?.date);
      if (!k) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [listFilteredInterviews]);

  const weekTimelineDays = useMemo(() => weekColumnDays(viewWeekStart), [viewWeekStart]);
  const dayTimelineDays = useMemo(() => [startOfDay(selectedDay)], [selectedDay]);

  const periodLabel = useMemo(() => {
    if (calendarView === "day") {
      return formatDayKey(toDayKey(selectedDay), {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    }
    if (calendarView === "month") {
      return formatDayKey(monthStartDayKey(toDayKey(selectedDay)), {
        month: "long",
        year: "numeric",
      });
    }
    const start = weekRange.dateFrom;
    const end = weekRange.dateTo;
    const startLabel = formatDayKey(start, { month: "short", day: "numeric" });
    const endLabel = formatDayKey(end, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return `${startLabel} – ${endLabel}`;
  }, [calendarView, selectedDay, weekRange.dateFrom, weekRange.dateTo]);

  const periodInterviewStats = useMemo(() => {
    let totalCount = 0;
    let totalMinutes = 0;
    let videoCount = 0;
    let videoMinutes = 0;
    let phoneCount = 0;
    let phoneMinutes = 0;

    for (const row of interviews) {
      if (!PERIOD_STATS_STATUSES.has(row.status)) continue;
      const day = interviewDayKey(row.interview?.date);
      if (!day || day < fetchRange.dateFrom || day > fetchRange.dateTo) continue;
      const intervieweeKey = interviewIntervieweeKey(row.interview ?? undefined);
      if (intervieweeKey && hiddenIntervieweeIds.has(intervieweeKey)) continue;
      if (hiddenProfileIds.has(row.associatedProfile)) continue;

      const minutes = defaultInterviewDurationMinutes(row.interview?.durationMinutes);
      totalCount += 1;
      totalMinutes += minutes;
      if (row.interview?.platform === "video") {
        videoCount += 1;
        videoMinutes += minutes;
      } else if (row.interview?.platform === "phone") {
        phoneCount += 1;
        phoneMinutes += minutes;
      }
    }

    return {
      totalCount,
      totalMinutes,
      videoCount,
      videoMinutes,
      phoneCount,
      phoneMinutes,
    };
  }, [
    interviews,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    hiddenIntervieweeIds,
    hiddenProfileIds,
  ]);

  const onSelectDay = useCallback(
    (day: Date) => {
      navigateCalendar(calendarView, day);
    },
    [navigateCalendar, calendarView]
  );

  const goToToday = useCallback(() => {
    navigateCalendar(calendarView, dayKeyToReferenceDate(todayDayKey()));
  }, [navigateCalendar, calendarView]);

  const goPrevPeriod = useCallback(() => {
    const key = toDayKey(selectedDay);
    if (calendarView === "day") {
      navigateCalendar(calendarView, dayKeyToReferenceDate(addDaysToDayKey(key, -1)));
    } else if (calendarView === "month") {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(monthStartDayKey(toDayKey(subMonths(selectedDay, 1))))
      );
    } else {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(addDaysToDayKey(startOfWeekDayKey(key), -7))
      );
    }
  }, [calendarView, selectedDay, navigateCalendar]);

  const goNextPeriod = useCallback(() => {
    const key = toDayKey(selectedDay);
    if (calendarView === "day") {
      navigateCalendar(calendarView, dayKeyToReferenceDate(addDaysToDayKey(key, 1)));
    } else if (calendarView === "month") {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(monthStartDayKey(toDayKey(addMonths(selectedDay, 1))))
      );
    } else {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(addDaysToDayKey(startOfWeekDayKey(key), 7))
      );
    }
  }, [calendarView, selectedDay, navigateCalendar]);

  const availabilityDayKeys = useMemo(
    () => dayKeysInRange(fetchRange.dateFrom, fetchRange.dateTo),
    [fetchRange.dateFrom, fetchRange.dateTo]
  );

  const openInterviewFromTimeline = useCallback((row: TimelineInterviewRow) => {
    router.push(`/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`);
  }, [router]);

  const focusInterviewOnCalendar = useCallback(
    (interview: ApplicationInterviewListRow) => {
      const dayKey = interviewDayKey(interview.interview?.date);
      if (!dayKey) return;
      pendingFocusSlotIdRef.current = interview._id;
      navigateCalendar(calendarView, dayKeyToReferenceDate(dayKey));
      // If the slot is already on screen (same range), focus now.
      requestAnimationFrame(() => {
        const id = pendingFocusSlotIdRef.current;
        if (!id) return;
        const el = document.querySelector(
          `[data-interview-slot="${id}"] button`
        ) as HTMLButtonElement | null;
        if (!el) return;
        pendingFocusSlotIdRef.current = null;
        el.focus();
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    },
    [calendarView, navigateCalendar]
  );

  useEffect(() => {
    if (slotsLoading) return;
    const id = pendingFocusSlotIdRef.current;
    if (!id) return;
    const el = document.querySelector(
      `[data-interview-slot="${id}"] button`
    ) as HTMLButtonElement | null;
    if (!el) return;
    pendingFocusSlotIdRef.current = null;
    el.focus();
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [
    slotsLoading,
    listFilteredInterviews,
    fetchRange.dateFrom,
    fetchRange.dateTo,
    calendarView,
  ]);

  const handleToggleScheduleQueueMode = useCallback(
    async (row: SchedulePanelRow, mode: ScheduleQueueMode) => {
      const prev = row.scheduleQueueMode ?? "todo";
      if (prev === mode) return;
      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      setScheduleRows((rows) =>
        rows.map((r) =>
          r._id === row._id ? { ...r, scheduleQueueMode: mode } : r
        )
      );
      try {
        await updateInterview({ slug, scheduleQueueMode: mode });
      } catch {
        setScheduleRows((rows) =>
          rows.map((r) =>
            r._id === row._id ? { ...r, scheduleQueueMode: prev } : r
          )
        );
      }
    },
    []
  );

  const handleAvailabilityEditingChange = useCallback(
    (editing: boolean) => {
      setAvailabilityEditing(editing);
      if (editing && calendarView === "month") {
        navigateCalendar("week", selectedDay);
      }
    },
    [calendarView, navigateCalendar, selectedDay]
  );

  const toggleAvailability = useCallback(() => {
    setSidePanel(sidePanel === "availability" ? null : "availability");
  }, [sidePanel, setSidePanel]);

  const toggleSchedule = useCallback(() => {
    setSidePanel(sidePanel === "schedule" ? null : "schedule");
  }, [sidePanel, setSidePanel]);

  const toggleTasks = useCallback(() => {
    setSidePanel(sidePanel === "tasks" ? null : "tasks");
  }, [sidePanel, setSidePanel]);

  const openCreateTask = useCallback(
    (applicationId: string) => {
      setEditTask(null);
      setCreateTaskApplicationId(applicationId);
      setCreateTaskOpen(true);
      setSidePanel("tasks");
    },
    [setSidePanel]
  );

  const openNewTask = useCallback(() => {
    setEditTask(null);
    setCreateTaskApplicationId(null);
    setCreateTaskOpen(true);
  }, []);

  const handleTaskStatus = useCallback((task: TaskRecord, status: TaskStatus) => {
    if (task.status === status) return;
    const deadline = task.deadline?.trim() ?? "";
    const assigneeId = task.assigneeId?.trim() ?? "";
    const description = task.description?.trim() ?? "";
    if (!deadline || !assigneeId || !description || !task.type) {
      toast.error("This task is missing required fields. Edit it before changing status.");
      return;
    }
    toastPromise(
      updateTask(task._id, {
        ...(task.applicationId ? { applicationId: task.applicationId } : {}),
        deadline,
        type: task.type,
        assigneeId,
        description,
        status,
      }),
      {
        loading: "Updating status…",
        success: "Status updated",
        error: "Failed to update status",
      }
    )
      .then(() => {
        setViewTask((current) =>
          current?._id === task._id ? { ...current, status } : current
        );
        setTaskListVersion((value) => value + 1);
      })
      .catch(() => {});
  }, []);

  const handleDeleteTask = useCallback((task: TaskRecord) => {
    if (!confirm("Delete this task?")) return;
    toastPromise(deleteTask(task._id), {
      loading: "Deleting…",
      success: "Task deleted",
      error: "Failed to delete task",
    })
      .then(() => {
        setViewTask((current) => (current?._id === task._id ? null : current));
        if (taskOpenIdRef.current === task._id) setTaskParam(null);
        setTaskListVersion((value) => value + 1);
      })
      .catch(() => {});
  }, []);

  const openTaskDetail = useCallback(
    (task: TaskRecord) => {
      setViewTask(task);
      setTaskParam(task._id);
    },
    [setTaskParam]
  );

  const closeTaskDetail = useCallback(() => {
    setViewTask(null);
    setTaskParam(null);
  }, [setTaskParam]);

  const handleEditTask = useCallback((task: TaskRecord) => {
    setViewTask(null);
    setTaskParam(null);
    setCreateTaskApplicationId(null);
    setEditTask(task);
    setCreateTaskOpen(true);
  }, [setTaskParam]);

  const handleDescriptionSaved = useCallback((interviewId: string, description: string) => {
    setInterviews((prev) =>
      prev.map((row) => {
        if (row._id !== interviewId) return row;
        const iv = row.interview && typeof row.interview === "object" ? row.interview : {};
        return {
          ...row,
          interview: { ...iv, description },
        };
      })
    );
  }, []);

  const handleNoteSaved = useCallback((interviewId: string, note: string) => {
    setInterviews((prev) =>
      prev.map((row) => {
        if (row._id !== interviewId) return row;
        const iv = row.interview && typeof row.interview === "object" ? row.interview : {};
        return {
          ...row,
          interview: { ...iv, note },
        };
      })
    );
  }, []);

  const handleRecordingsChange = useCallback((interviewId: string, recordings: string[]) => {
    setInterviews((prev) =>
      prev.map((row) => (row._id === interviewId ? { ...row, recordings } : row))
    );
  }, []);

  const handleStatusChanged = useCallback(
    (interviewId: string, status: InterviewWorkflowStatus) => {
      setInterviews((prev) =>
        prev.map((row) => {
          if (row._id !== interviewId) return row;
          if (status !== "scheduling") return { ...row, status };
          const iv =
            row.interview && typeof row.interview === "object"
              ? { ...row.interview }
              : {};
          return {
            ...row,
            status,
            interview: {
              ...iv,
              date: undefined,
              time: undefined,
              durationMinutes: undefined,
              intervieweeId: undefined,
              who: undefined,
              platform: undefined,
            },
          };
        })
      );
      if (status === "scheduling") {
        void loadScheduleRows({ silent: true });
      }
    },
    [loadScheduleRows]
  );

  const handleInterviewDetailsChanged = useCallback(
    (interviewId: string, patch: Partial<InterviewDetails>) => {
      setInterviews((prev) =>
        prev.map((row) => {
          if (row._id !== interviewId) return row;
          const iv = row.interview && typeof row.interview === "object" ? row.interview : {};
          return {
            ...row,
            interview: { ...iv, ...patch },
          };
        })
      );
    },
    []
  );

  const handleInterviewDeleted = useCallback((interviewId: string) => {
    setInterviews((prev) => prev.filter((row) => row._id !== interviewId));
    setScheduleRows((prev) => prev.filter((row) => row._id !== interviewId));
    setPendingPlacementIds((prev) => {
      if (!prev.has(interviewId)) return prev;
      const next = new Set(prev);
      next.delete(interviewId);
      return next;
    });
    setPlacementHoverId((id) => (id === interviewId ? null : id));
    setPlacementMovingId((id) => (id === interviewId ? null : id));
  }, []);

  const handleScheduleCreated = useCallback(() => {
    setSidePanel("schedule");
    void loadScheduleRows({ silent: true });
  }, [loadScheduleRows, setSidePanel]);

  const handleDeleteDraggedSchedule = useCallback(async (row: SchedulePanelRow) => {
    if (
      !confirm(
        "Delete this interview? The application will stay; only this interview row is removed."
      )
    ) {
      return;
    }
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    try {
      await toastPromise(deleteInterviewApi(slug), {
        loading: "Deleting…",
        success: "Interview deleted",
        error: (e) => (e instanceof Error ? e.message : "Delete failed"),
      });
      handleInterviewDeleted(row._id);
    } catch {
      // toastPromise surfaced the error
    }
  }, [handleInterviewDeleted]);

  const handleScheduleDrop = useCallback(
    (payload: {
      interviewId: string;
      applicationId: string;
      date: string;
      time: string;
      durationMinutes: number;
    }) => {
      if (pendingPlacementIds.size > 0) return;
      const scheduleRow = scheduleRows.find((r) => r._id === payload.interviewId);
      if (!scheduleRow) return;

      const existingIv =
        scheduleRow.interview && typeof scheduleRow.interview === "object"
          ? scheduleRow.interview
          : {};
      const nextIv: InterviewDetails = {
        ...existingIv,
        date: payload.date,
        time: payload.time,
        durationMinutes: payload.durationMinutes || SCHEDULE_DROP_DURATION_MINUTES,
      };
      if (
        nextIv.round === undefined ||
        nextIv.round === null ||
        `${nextIv.round}`.trim() === ""
      ) {
        nextIv.round = 1;
      }

      // Local placement only — keep list row until Confirm.
      setInterviews((prev) => {
        const mapped: InterviewRow = {
          _id: scheduleRow._id,
          associatedApplication: scheduleRow.associatedApplication,
          associatedProfile: scheduleRow.associatedProfile,
          associatedJob: scheduleRow.associatedJob,
          status: "scheduling",
          interview: nextIv,
          applicationCreatedAt: scheduleRow.applicationCreatedAt,
          updatedAt: new Date().toISOString(),
        };
        const without = prev.filter((r) => r._id !== payload.interviewId);
        return [...without, mapped];
      });
      setPendingPlacementIds((prev) => new Set(prev).add(payload.interviewId));
      setPlacementHoverId(payload.interviewId);
    },
    [pendingPlacementIds, scheduleRows]
  );

  const scheduleDndSensors = useSensors(
    useSensor(PointerSensor, {
      // Small threshold so clicks still work, without the sticky "pull free" feel.
      activationConstraint: { distance: 3 },
    })
  );

  const scheduleCollisionDetection = useCallback<CollisionDetection>((args) => {
    // Pointer-only so calendar previews / drops don't snap when outside the grid.
    return pointerWithin(args);
  }, []);

  const activeScheduleDragRow = useMemo(
    () =>
      activeScheduleDragId
        ? scheduleRows.find((r) => r._id === activeScheduleDragId) ?? null
        : null,
    [activeScheduleDragId, scheduleRows]
  );

  const scheduleListCount = scheduleRows.length;

  const onScheduleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current;
    if (!isScheduleDragData(data)) return;
    setActiveScheduleDragId(data.interviewId);
    setScheduleDropBlocked(false);
    if (event.activatorEvent instanceof PointerEvent) {
      scheduleDragPointerRef.current = {
        x: event.activatorEvent.clientX,
        y: event.activatorEvent.clientY,
      };
    }
    // Track real viewport coordinates. dnd-kit's event.delta is scroll-adjusted when
    // the pointer enters the scrolled calendar, which would skew clientPointToSlot.
    stopSchedulePointerTracking();
    const onPointerMove = (e: PointerEvent) => {
      scheduleDragPointerRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", onPointerMove);
    stopSchedulePointerTrackingRef.current = () => {
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [stopSchedulePointerTracking]);

  const syncScheduleDropBlocked = useCallback(
    (overId: string | number | undefined | null) => {
      const dayKey = parseCalendarDayDropId(overId);
      const pointer = scheduleDragPointerRef.current;
      if (!dayKey || !pointer || calendarView === "month") {
        setScheduleDropBlocked(false);
        return;
      }
      const el = document.querySelector(
        `[data-timeline-day="${dayKey}"]`
      ) as HTMLElement | null;
      if (!el) {
        setScheduleDropBlocked(false);
        return;
      }
      const point = clientPointToSlot({
        columnEl: el,
        clientY: pointer.y,
        dayKey,
        durationMinutes: SCHEDULE_DROP_DURATION_MINUTES,
      });
      setScheduleDropBlocked(isInterviewStartInPast(point.date, point.time));
    },
    [calendarView]
  );

  const onScheduleDragMove = useCallback(
    (event: DragMoveEvent) => {
      if (!isScheduleDragData(event.active.data.current)) return;
      syncScheduleDropBlocked(event.over?.id);
    },
    [syncScheduleDropBlocked]
  );

  const onScheduleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const data = event.active.data.current;
      setActiveScheduleDragId(null);
      setScheduleDropBlocked(false);
      stopSchedulePointerTracking();
      if (!isScheduleDragData(data)) {
        scheduleDragPointerRef.current = null;
        return;
      }

      const overId = event.over?.id;
      if (overId === SCHEDULE_DELETE_BIN_ID) {
        const row = scheduleRows.find((r) => r._id === data.interviewId);
        scheduleDragPointerRef.current = null;
        if (row) void handleDeleteDraggedSchedule(row);
        return;
      }

      const dayKey = parseCalendarDayDropId(overId);
      const pointer = scheduleDragPointerRef.current;
      scheduleDragPointerRef.current = null;
      if (!dayKey || !pointer || calendarView === "month") return;

      const el = document.querySelector(
        `[data-timeline-day="${dayKey}"]`
      ) as HTMLElement | null;
      if (!el) return;

      const point = clientPointToSlot({
        columnEl: el,
        clientY: pointer.y,
        dayKey,
        durationMinutes: SCHEDULE_DROP_DURATION_MINUTES,
      });
      if (isInterviewStartInPast(point.date, point.time)) return;
      // Confirm one placement at a time — block another drop while one is pending.
      if (pendingPlacementIds.size > 0) return;
      handleScheduleDrop({
        interviewId: data.interviewId,
        applicationId: data.applicationId,
        date: point.date,
        time: point.time,
        durationMinutes: SCHEDULE_DROP_DURATION_MINUTES,
      });
    },
    [
      calendarView,
      handleDeleteDraggedSchedule,
      handleScheduleDrop,
      pendingPlacementIds,
      scheduleRows,
      stopSchedulePointerTracking,
    ]
  );

  const onScheduleDragCancel = useCallback(() => {
    setActiveScheduleDragId(null);
    setScheduleDropBlocked(false);
    stopSchedulePointerTracking();
    scheduleDragPointerRef.current = null;
  }, [stopSchedulePointerTracking]);

  const handleConfirmPlacement = useCallback(
    async (
      row: TimelineInterviewRow,
      patch: {
        platform: InterviewPlatform;
        intervieweeId: string;
        description: string;
        time: string;
        durationMinutes: number;
      }
    ) => {
      const iv =
        row.interview && typeof row.interview === "object" ? row.interview : {};
      const nextIv: InterviewDetails = {
        ...iv,
        platform: patch.platform,
        intervieweeId: patch.intervieweeId,
        description: patch.description,
        time: patch.time,
        durationMinutes: patch.durationMinutes,
      };
      if (
        nextIv.round === undefined ||
        nextIv.round === null ||
        `${nextIv.round}`.trim() === ""
      ) {
        nextIv.round = 1;
      }

      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      setPlacementConfirmingId(row._id);
      try {
        await toastPromise(
          updateInterview({
            slug,
            interview: nextIv as Record<string, unknown>,
          }),
          {
            loading: "Confirming…",
            success: "Interview confirmed",
            error: (e) => (e instanceof Error ? e.message : "Confirm failed"),
          }
        );
        setInterviews((prev) =>
          prev.map((r) =>
            r._id === row._id
              ? {
                  ...r,
                  status: "scheduled",
                  interview: {
                    ...(r.interview && typeof r.interview === "object"
                      ? r.interview
                      : {}),
                    ...nextIv,
                  },
                }
              : r
          )
        );
        setScheduleRows((prev) => prev.filter((r) => r._id !== row._id));
        setPendingPlacementIds((prev) => {
          const next = new Set(prev);
          next.delete(row._id);
          return next;
        });
        setPlacementHoverId(null);
      } catch {
        // toastPromise surfaced the error
      } finally {
        setPlacementConfirmingId(null);
      }
    },
    []
  );

  const handleCancelPlacement = useCallback((row: TimelineInterviewRow) => {
    setInterviews((prev) => prev.filter((r) => r._id !== row._id));
    setPendingPlacementIds((prev) => {
      if (!prev.has(row._id)) return prev;
      const next = new Set(prev);
      next.delete(row._id);
      return next;
    });
    setPlacementHoverId((id) => (id === row._id ? null : id));
    setPlacementMovingId((id) => (id === row._id ? null : id));
  }, []);

  const handlePlacementMoveStart = useCallback((row: TimelineInterviewRow) => {
    setPlacementMovingId(row._id);
  }, []);

  const handlePlacementMoveEnd = useCallback((row: TimelineInterviewRow) => {
    setPlacementMovingId(null);
    setPlacementHoverId(row._id);
  }, []);

  /** Geometry stays local until Confirm — no server write on move/resize end. */
  const handleSlotGeometryCommit = useCallback(
    (_row: TimelineInterviewRow, _patch: Partial<InterviewDetails>) => {},
    []
  );

  const intervieweeOptions = useMemo(
    () =>
      interviewees.map((p) => ({
        id: p._id,
        name: p.name?.trim() || p._id,
        avatar: p.avatar ?? null,
      })),
    [interviewees]
  );

  const timelinePlacementProps = {
    placementSlotIds: pendingPlacementIds,
    placementHoverId,
    placementMovingId,
    onPlacementHoverIdChange: setPlacementHoverId,
    placementConfirmingId,
    onConfirmPlacement: handleConfirmPlacement,
    onCancelPlacement: handleCancelPlacement,
    onPlacementMoveStart: handlePlacementMoveStart,
    onPlacementMoveEnd: handlePlacementMoveEnd,
    onSlotGeometryCommit: handleSlotGeometryCommit,
  };

  return (
    <div className="box-border flex h-full min-h-0 flex-col overflow-hidden px-4 py-3">
      <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)] gap-4 overflow-hidden">
        <ScrollArea className="min-h-0 w-60">
          <aside className="w-60 space-y-3 pr-3">
            <InterviewSideCalendar
              selectedDay={selectedDay}
              onSelectDay={onSelectDay}
              countsByDayKey={countsByDayKey}
            />
            <CalendarFilterSection
              title="Interviewees"
              items={intervieweeFilterItems}
              hiddenIds={hiddenIntervieweeIds}
              onToggle={toggleHiddenInterviewee}
              onSetAllChecked={setAllIntervieweesChecked}
              colorForId={intervieweeCheckboxClassNames}
              defaultOpen
            />
            <CalendarFilterSection
              title="Profiles"
              items={profileFilterItems}
              hiddenIds={hiddenProfileIds}
              onToggle={toggleHiddenProfile}
              onSetAllChecked={setAllProfilesChecked}
              styleForId={(id) =>
                profileCheckboxStyle(
                  profileColors[id] ?? resolveProfileColor(id),
                )
              }
              defaultOpen
            />
          </aside>
        </ScrollArea>

        <section className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden">
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={goToToday}>
              Today
            </Button>
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={
                  calendarView === "day"
                    ? "Previous day"
                    : calendarView === "month"
                      ? "Previous month"
                      : "Previous week"
                }
                onClick={goPrevPeriod}
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={
                  calendarView === "day"
                    ? "Next day"
                    : calendarView === "month"
                      ? "Next month"
                      : "Next week"
                }
                onClick={goNextPeriod}
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 overflow-hidden">
              <div className="truncate text-base font-semibold text-foreground sm:text-lg">
                {periodLabel}
              </div>
              <div
                className="min-w-0 truncate text-xs text-muted-foreground sm:text-sm mx-3"
                title={[
                  `📅 ${periodInterviewStats.totalCount} (${formatDurationHours(periodInterviewStats.totalMinutes)})`,
                  `💻 ${periodInterviewStats.videoCount} (${formatDurationHours(periodInterviewStats.videoMinutes)})`,
                  `📞 ${periodInterviewStats.phoneCount} (${formatDurationHours(periodInterviewStats.phoneMinutes)})`,
                ].join(" · ")}
              >
                <span>
                  📅 {periodInterviewStats.totalCount} (
                  {formatDurationHours(periodInterviewStats.totalMinutes)})
                </span>
                <span className="mx-1.5 text-border">·</span>
                <span>
                  💻 {periodInterviewStats.videoCount} (
                  {formatDurationHours(periodInterviewStats.videoMinutes)})
                </span>
                <span className="mx-1.5 text-border">·</span>
                <span>
                  📞 {periodInterviewStats.phoneCount} (
                  {formatDurationHours(periodInterviewStats.phoneMinutes)})
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <InterviewCalendarSearch
                profileMap={profileMap}
                profileColors={profileColors}
                profileDetailLinks={profileDetailLinks}
                onSelectInterview={focusInterviewOnCalendar}
                onScheduleCreated={() => {
                  setSidePanel("schedule");
                  void loadScheduleRows({ silent: true });
                }}
                onCreateTask={openCreateTask}
              />
              <div
                data-slot="button-group"
                className="ml-8 flex items-center rounded-lg border border-border p-0.5"
              >
                <Button
                  type="button"
                  variant={tasksOpen ? "secondary" : "ghost"}
                  size="icon-sm"
                  className="relative"
                  aria-label="Tasks"
                  title="Tasks"
                  aria-pressed={tasksOpen}
                  onClick={toggleTasks}
                >
                  <ListTodo className="size-4" />
                  {pendingTaskCount > 0 ? (
                    <BubbleReactions
                      side="top"
                      align="end"
                      className="pointer-events-none right-0 left-auto h-4 min-w-4 translate-x-1/4 -translate-y-1/4 justify-center bg-destructive px-1 text-[10px] font-bold text-highlight-foreground ring ring-background"
                      aria-label={`${pendingTaskCount} pending tasks`}
                    >
                      {pendingTaskCount > 99 ? "99+" : pendingTaskCount}
                    </BubbleReactions>
                  ) : null}
                </Button>
                <Button
                  type="button"
                  variant={availabilityOpen ? "secondary" : "ghost"}
                  size="icon-sm"
                  aria-label="Extract availability"
                  title="Extract availability"
                  aria-pressed={availabilityOpen}
                  onClick={toggleAvailability}
                >
                  <CalendarClock className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant={scheduleOpen ? "secondary" : "ghost"}
                  size="icon-sm"
                  className="relative"
                  aria-label="Scheduling queue"
                  title="Scheduling queue"
                  aria-pressed={scheduleOpen}
                  onClick={toggleSchedule}
                >
                  <CalendarPlus className="size-4" />
                  {scheduleListCount > 0 ? (
                    <BubbleReactions
                      side="top"
                      align="end"
                      className="pointer-events-none right-0 left-auto h-4 min-w-4 translate-x-1/4 -translate-y-1/4 justify-center bg-destructive px-1 text-[10px] font-bold text-highlight-foreground ring ring-background"
                      aria-label={`${scheduleListCount} interviews to schedule`}
                    >
                      {scheduleListCount > 99 ? "99+" : scheduleListCount}
                    </BubbleReactions>
                  ) : null}
                </Button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Calendar settings"
                title="Calendar settings"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings className="size-4" />
              </Button>
              <div className="p-1">
                <NativeSelect
                  size="sm"
                  aria-label="Calendar period"
                  className="min-w-24 border-0 bg-card shadow-sm"
                  value={calendarView}
                  onChange={(e) => {
                    const view = e.target.value as CalendarPanelView;
                    navigateCalendar(view, selectedDay);
                  }}
                >
                  <NativeSelectOption value="day">Day</NativeSelectOption>
                  <NativeSelectOption value="week">Week</NativeSelectOption>
                  <NativeSelectOption value="month">Month</NativeSelectOption>
                </NativeSelect>
              </div>
            </div>
          </div>
          <DndContext
            sensors={scheduleDndSensors}
            collisionDetection={scheduleCollisionDetection}
            onDragStart={onScheduleDragStart}
            onDragMove={onScheduleDragMove}
            onDragEnd={onScheduleDragEnd}
            onDragCancel={onScheduleDragCancel}
          >
          <div
            className={cn(
              "relative flex min-h-0 min-w-0 overflow-hidden",
              sidePanelOpen && "gap-3"
            )}
          >
            <div
              className="relative h-full min-h-0 min-w-0 flex-1 overflow-hidden"
              onContextMenu={(e) => e.preventDefault()}
            >
              {slotsLoading ? (
                <div
                  className="absolute inset-0 z-40 flex items-center justify-center bg-background/40"
                  aria-busy
                  aria-label="Loading interviews"
                >
                  <Loader2Icon className="size-8 animate-spin text-muted-foreground" />
                </div>
              ) : null}
              {calendarView === "month" ? (
                <InterviewMonthGrid
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  profileColors={profileColors}
                  onOpenRecording={setRecordingParam}
                  onOpenDescription={setDescriptionParam}
                />
              ) : null}
              {calendarView === "week" ? (
                <InterviewCalendarTimeline
                  mode="week"
                  columnDays={weekTimelineDays}
                  viewWeekStart={viewWeekStart}
                  onViewWeekStartChange={onSelectDay}
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  historyByApplication={historyByApplication}
                  profileMap={profileMap}
                  profileColors={profileColors}
                  whoLabel={whoLabel}
                  avatarMap={avatarMap}
                  intervieweeOptions={intervieweeOptions}
                  onOpenInterview={openInterviewFromTimeline}
                  onOpenRecording={setRecordingParam}
                  onOpenDescription={setDescriptionParam}
                  onStatusChanged={handleStatusChanged}
                  onInterviewDetailsChanged={handleInterviewDetailsChanged}
                  onDeleted={handleInterviewDeleted}
                  availabilityDays={availabilityOpen ? availabilityDays : []}
                  availabilityEditable={availabilityOpen && availabilityEditing}
                  onAvailabilityDaysChange={
                    availabilityOpen && availabilityEditing ? setAvailabilityDays : undefined
                  }
                  selectedSlotId={placementHoverId}
                  hideHeader
                  fillHeight
                  {...timelinePlacementProps}
                  onSelectHistoryInterview={focusInterviewOnCalendar}
                  onScheduleCreated={handleScheduleCreated}
                  onCreateTask={openCreateTask}
                />
              ) : null}
              {calendarView === "day" ? (
                <InterviewCalendarTimeline
                  mode="day"
                  columnDays={dayTimelineDays}
                  viewWeekStart={viewWeekStart}
                  onViewWeekStartChange={onSelectDay}
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  historyByApplication={historyByApplication}
                  profileMap={profileMap}
                  profileColors={profileColors}
                  whoLabel={whoLabel}
                  avatarMap={avatarMap}
                  intervieweeOptions={intervieweeOptions}
                  onOpenInterview={openInterviewFromTimeline}
                  onOpenRecording={setRecordingParam}
                  onOpenDescription={setDescriptionParam}
                  onStatusChanged={handleStatusChanged}
                  onInterviewDetailsChanged={handleInterviewDetailsChanged}
                  onDeleted={handleInterviewDeleted}
                  availabilityDays={availabilityOpen ? availabilityDays : []}
                  availabilityEditable={availabilityOpen && availabilityEditing}
                  onAvailabilityDaysChange={
                    availabilityOpen && availabilityEditing ? setAvailabilityDays : undefined
                  }
                  selectedSlotId={placementHoverId}
                  hideHeader
                  fillHeight
                  {...timelinePlacementProps}
                  onSelectHistoryInterview={focusInterviewOnCalendar}
                  onScheduleCreated={handleScheduleCreated}
                  onCreateTask={openCreateTask}
                />
              ) : null}
            </div>
            {sidePanelOpen ? (
              <div className="relative h-full w-80 shrink-0">
                <div
                  className={cn(
                    "absolute inset-0 flex min-h-0 flex-col",
                    sidePanel !== "availability" && "hidden"
                  )}
                >
                  <InterviewAvailabilityPanel
                    dayKeys={availabilityDayKeys}
                    interviews={availabilityInterviews}
                    users={intervieweeOptions}
                    currentUserId={session?.user?.id}
                    active={sidePanel === "availability"}
                    previewDays={availabilityDays}
                    editing={availabilityEditing}
                    onClose={closeSidePanel}
                    onDaysChange={
                      sidePanel === "availability"
                        ? handleAvailabilityDaysChange
                        : undefined
                    }
                    onEditingChange={handleAvailabilityEditingChange}
                  />
                </div>
                <div
                  className={cn(
                    "absolute inset-0 flex min-h-0 flex-col",
                    sidePanel !== "schedule" && "hidden"
                  )}
                >
                  <InterviewSchedulePanel
                    rows={scheduleRows}
                    loading={scheduleLoading}
                    profileMap={profileMap}
                    profileDetailLinks={profileDetailLinks}
                    profileColors={profileColors}
                    onClose={closeSidePanel}
                    onToggleQueueMode={handleToggleScheduleQueueMode}
                    placedIds={pendingPlacementIds}
                  />
                </div>
                <div
                  className={cn(
                    "absolute inset-0 flex min-h-0 flex-col",
                    sidePanel !== "tasks" && "hidden"
                  )}
                >
                  <InterviewTasksPanel
                    rows={taskRows}
                    loading={taskLoading}
                    status={taskStatus}
                    pendingCount={pendingTaskCount}
                    onStatusChange={setTaskStatus}
                    onClose={closeSidePanel}
                    onSelect={openTaskDetail}
                    onCreate={openNewTask}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <DragOverlay dropAnimation={null}>
            {activeScheduleDragRow ? (
              <ScheduleDragOverlayCard
                row={activeScheduleDragRow}
                profileName={
                  profileMap[activeScheduleDragRow.associatedProfile] ||
                  activeScheduleDragRow.associatedProfile ||
                  "—"
                }
                profileColor={
                  profileColors[activeScheduleDragRow.associatedProfile] ??
                  resolveProfileColor(activeScheduleDragRow.associatedProfile)
                }
                pointerRef={scheduleDragPointerRef}
                dropBlocked={scheduleDropBlocked}
              />
            ) : null}
          </DragOverlay>
          </DndContext>
        </section>
      </div>
      {recordingRow && isInterviewPast(recordingRow.interview) ? (
        <InterviewRecordingsDialog
          key={recordingRow._id}
          open
          onOpenChange={(next) => {
            if (!next) setRecordingParam(null);
          }}
          row={recordingRow}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          profileColors={profileColors}
          intervieweeName={whoLabel(recordingRow.interview)}
          avatarUrl={resolveAvatarUrl(
            recordingRow.interview?.intervieweeId
              ? avatarMap[recordingRow.interview.intervieweeId]
              : null
          )}
          onNoteSaved={(note) => handleNoteSaved(recordingRow._id, note)}
          onDescriptionSaved={(description) =>
            handleDescriptionSaved(recordingRow._id, description)
          }
          onRecordingsChange={(recordings) =>
            handleRecordingsChange(recordingRow._id, recordings)
          }
        />
      ) : null}
      {descriptionRow && !isInterviewPast(descriptionRow.interview) ? (
        <InterviewDescriptionSheet
          key={descriptionRow._id}
          open
          onOpenChange={(next) => {
            if (!next) setDescriptionParam(null);
          }}
          row={descriptionRow}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          profileColors={profileColors}
          intervieweeName={whoLabel(descriptionRow.interview)}
          avatarUrl={resolveAvatarUrl(
            descriptionRow.interview?.intervieweeId
              ? avatarMap[descriptionRow.interview.intervieweeId]
              : null
          )}
          onOpenInterview={() => openInterviewFromTimeline(descriptionRow)}
          onSaved={(description) => handleDescriptionSaved(descriptionRow._id, description)}
        />
      ) : null}
      <CreateTaskDialog
        open={createTaskOpen}
        applicationId={editTask ? null : createTaskApplicationId}
        taskId={editTask?._id ?? null}
        task={editTask}
        catalogReady
        onOpenChange={(next) => {
          if (!next) {
            setCreateTaskOpen(false);
            setEditTask(null);
          }
        }}
        onCreated={() => {
          const created = !editTask;
          setCreateTaskOpen(false);
          setEditTask(null);
          if (created) setTaskStatus("pending");
          setTaskListVersion((value) => value + 1);
        }}
      />
      <TaskViewDialog
        open={viewTask != null}
        task={viewTask}
        onOpenChange={(next) => {
          if (!next) closeTaskDetail();
        }}
        onStatusChange={
          viewTask ? (status) => handleTaskStatus(viewTask, status) : undefined
        }
        onEdit={isAdmin && viewTask ? () => handleEditTask(viewTask) : undefined}
        onDelete={viewTask ? () => handleDeleteTask(viewTask) : undefined}
      />
      <InterviewCalendarSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onSaved={handleSettingsSaved}
      />
    </div>
  );
}

function InterviewsPageFallback() {
  return (
    <div className="box-border flex h-full min-h-0 flex-col overflow-hidden px-4 py-3">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <Loader2Icon className="size-8 animate-spin text-muted-foreground" />
      </div>
    </div>
  );
}

export default function InterviewsPage() {
  return (
    <Suspense fallback={<InterviewsPageFallback />}>
      <InterviewsPageContent />
    </Suspense>
  );
}
