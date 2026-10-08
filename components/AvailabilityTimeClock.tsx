"use client";

import { useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { formatMinutesClock } from "@/lib/interviewAvailability";

const STEP = 30;
/** Earliest start and latest end: 7:00 AM through 7:00 PM. */
const WINDOW_START = 7 * 60;
const WINDOW_END = 19 * 60;
const SPAN = WINDOW_END - WINDOW_START;
const FACE = 12 * 60;
/** 7 on a normal clock, clockwise from 12. */
const SEVEN_DEG = (7 / 12) * 360;
const SIZE = 228;
const CX = SIZE / 2;
const CY = SIZE / 2;
const PIN_R = 96;
const LABEL_R = 74;
const ARC_R = 96;

type Pin = "start" | "end";

function snapWindow(raw: number): number {
  const clamped = Math.min(WINDOW_END, Math.max(WINDOW_START, raw));
  const snapped = Math.round((clamped - WINDOW_START) / STEP) * STEP + WINDOW_START;
  return Math.min(WINDOW_END, Math.max(WINDOW_START, snapped));
}

function minutesFromPointer(
  clientX: number,
  clientY: number,
  bounds: DOMRect,
  pin: Pin
): number | null {
  const dx = clientX - (bounds.left + bounds.width / 2);
  const dy = clientY - (bounds.top + bounds.height / 2);
  if (dx * dx + dy * dy < 36) return null;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  let fromTop = deg + 90;
  if (fromTop < 0) fromTop += 360;
  if (fromTop >= 360) fromTop -= 360;
  // 7:00 AM and 7:00 PM share the 7 on the clock.
  const fromSeven = Math.abs(fromTop - SEVEN_DEG);
  if (fromSeven < 7.5) {
    return pin === "end" ? WINDOW_END : WINDOW_START;
  }
  const face = (fromTop / 360) * FACE;
  // 12 through 6 is the afternoon side of this window. 8 through 11 is the morning.
  if (fromTop < SEVEN_DEG) return snapWindow(12 * 60 + face);
  return snapWindow(face);
}

function nextStart(raw: number, end: number): number | null {
  const snapped = snapWindow(raw);
  if (snapped >= end) return null;
  return snapped;
}

function nextEnd(raw: number, start: number): number | null {
  const snapped = snapWindow(raw);
  if (snapped <= start) return null;
  return snapped;
}

/** Clock position: 12 at the top, clockwise. 7:00 AM and 7:00 PM both land on 7. */
function pointAt(minutes: number, radius: number): { x: number; y: number } {
  const face = ((minutes % FACE) + FACE) % FACE;
  const rad = (face / FACE) * Math.PI * 2;
  return {
    x: CX + radius * Math.sin(rad),
    y: CY - radius * Math.cos(rad),
  };
}

function clockDegrees(minutes: number): number {
  const face = ((minutes % FACE) + FACE) % FACE;
  return (face / FACE) * 360;
}

/** Hour numeral for a normal face. 1–6 are afternoon, 7–11 are morning, 12 is noon. */
function hourMarkMinutes(hour: number): number {
  if (hour === 12) return 12 * 60;
  if (hour < 7) return (hour + 12) * 60;
  return hour * 60;
}

export function AvailabilityTimeClock({
  startMinutes,
  endMinutes,
  timezoneLabel,
  onChange,
}: {
  startMinutes: number;
  endMinutes: number;
  timezoneLabel: string;
  onChange: (startMinutes: number, endMinutes: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Pin | null>(null);

  const apply = (pin: Pin, raw: number) => {
    if (pin === "start") {
      const next = nextStart(raw, endMinutes);
      if (next == null || next === startMinutes) return;
      onChange(next, endMinutes);
      return;
    }
    const next = nextEnd(raw, startMinutes);
    if (next == null || next === endMinutes) return;
    onChange(startMinutes, next);
  };

  const onPointerDown = (pin: Pin) => (event: ReactPointerEvent<SVGElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = pin;
  };

  const onPointerMove = (event: ReactPointerEvent<SVGElement>) => {
    const pin = dragRef.current;
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!pin || !bounds) return;
    const raw = minutesFromPointer(event.clientX, event.clientY, bounds, pin);
    if (raw == null) return;
    apply(pin, raw);
  };

  const onPointerUp = (event: ReactPointerEvent<SVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  const nudge = (pin: Pin, delta: number) => {
    if (pin === "start") {
      const next = nextStart(startMinutes + delta, endMinutes);
      if (next != null) onChange(next, endMinutes);
      return;
    }
    const next = nextEnd(endMinutes + delta, startMinutes);
    if (next != null) onChange(startMinutes, next);
  };

  const sweep = Math.max(0, endMinutes - startMinutes);
  const circumference = 2 * Math.PI * ARC_R;
  const dash = (sweep / SPAN) * circumference;
  const start = pointAt(startMinutes, PIN_R);
  const end = pointAt(endMinutes, PIN_R);
  const pinsOverlap = Math.hypot(start.x - end.x, start.y - end.y) < 1;
  let startPin = start;
  let endPin = end;
  if (pinsOverlap) {
    const vx = start.x - CX;
    const vy = start.y - CY;
    const len = Math.hypot(vx, vy) || 1;
    const tx = (-vy / len) * 13;
    const ty = (vx / len) * 13;
    startPin = { x: start.x + tx, y: start.y + ty };
    endPin = { x: end.x - tx, y: end.y - ty };
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-auto w-full max-w-56 touch-none select-none"
        role="group"
        aria-label="Workday time range"
      >
        <circle
          cx={CX}
          cy={CY}
          r={ARC_R}
          fill="none"
          stroke="currentColor"
          className="text-border"
          strokeWidth={10}
        />
        {sweep >= SPAN ? (
          <circle
            cx={CX}
            cy={CY}
            r={ARC_R}
            fill="none"
            stroke="currentColor"
            className="text-primary/40"
            strokeWidth={10}
          />
        ) : (
          <circle
            cx={CX}
            cy={CY}
            r={ARC_R}
            fill="none"
            stroke="currentColor"
            className="text-primary/40"
            strokeWidth={10}
            strokeLinecap="butt"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform={`rotate(${clockDegrees(startMinutes) - 90} ${CX} ${CY})`}
          />
        )}
        {Array.from({ length: SPAN / STEP }, (_, index) => {
          const minutes = WINDOW_START + index * STEP;
          const onHour = minutes % 60 === 0;
          const isWindowEdge = minutes === WINDOW_START;
          const point = pointAt(minutes, PIN_R);
          const selected = minutes >= startMinutes && minutes < endMinutes;
          return (
            <circle
              key={minutes}
              cx={point.x}
              cy={point.y}
              r={isWindowEdge ? 4.2 : onHour ? 2.6 : 1.7}
              fill="currentColor"
              className={
                isWindowEdge
                  ? "text-amber-500"
                  : selected
                    ? "text-primary"
                    : "text-muted-foreground/45"
              }
            />
          );
        })}
        {Array.from({ length: 12 }, (_, hour) => {
          const mark = hour === 0 ? 12 : hour;
          if (mark === 7) {
            const am = pointAt(hourMarkMinutes(7), LABEL_R + 2);
            const pm = pointAt(hourMarkMinutes(7), LABEL_R - 12);
            return (
              <g key={mark}>
                <text
                  x={am.x}
                  y={am.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-amber-600 text-[8px] font-semibold dark:fill-amber-400"
                >
                  7am
                </text>
                <text
                  x={pm.x}
                  y={pm.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-amber-600 text-[8px] font-semibold dark:fill-amber-400"
                >
                  7pm
                </text>
              </g>
            );
          }
          const point = pointAt(hourMarkMinutes(mark), LABEL_R);
          return (
            <text
              key={mark}
              x={point.x}
              y={point.y}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-muted-foreground text-[11px] font-medium"
            >
              {mark}
            </text>
          );
        })}
        <text
          x={CX}
          y={CY - 22}
          textAnchor="middle"
          className="fill-muted-foreground text-[8px]"
        >
          Start
        </text>
        <text
          x={CX}
          y={CY - 8}
          textAnchor="middle"
          fill="currentColor"
          className="text-primary text-[12px] font-medium"
        >
          {formatMinutesClock(startMinutes)}
        </text>
        <text
          x={CX}
          y={CY + 10}
          textAnchor="middle"
          className="fill-foreground text-[11px] font-semibold"
        >
          {timezoneLabel}
        </text>
        <text
          x={CX}
          y={CY + 26}
          textAnchor="middle"
          className="fill-muted-foreground text-[8px]"
        >
          End
        </text>
        <text
          x={CX}
          y={CY + 40}
          textAnchor="middle"
          className="fill-foreground text-[12px] font-medium"
        >
          {formatMinutesClock(endMinutes)}
        </text>
        <TimePin
          pin="start"
          label="Start time"
          minutes={startMinutes}
          cx={startPin.x}
          cy={startPin.y}
          onPointerDown={onPointerDown("start")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onNudge={(delta) => nudge("start", delta)}
        />
        <TimePin
          pin="end"
          label="End time"
          minutes={endMinutes}
          cx={endPin.x}
          cy={endPin.y}
          onPointerDown={onPointerDown("end")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onNudge={(delta) => nudge("end", delta)}
        />
      </svg>
      <p className="text-center text-xs text-muted-foreground">
        7:00 AM to 7:00 PM. Drag the pins in 30-minute steps.
      </p>
    </div>
  );
}

function TimePin({
  pin,
  label,
  minutes,
  cx,
  cy,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onNudge,
}: {
  pin: Pin;
  label: string;
  minutes: number;
  cx: number;
  cy: number;
  onPointerDown: (event: ReactPointerEvent<SVGElement>) => void;
  onPointerMove: (event: ReactPointerEvent<SVGElement>) => void;
  onPointerUp: (event: ReactPointerEvent<SVGElement>) => void;
  onNudge: (delta: number) => void;
}) {
  const onKeyDown = (event: ReactKeyboardEvent<SVGElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onNudge(STEP);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onNudge(-STEP);
    }
  };

  const shared = {
    role: "slider" as const,
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": WINDOW_START,
    "aria-valuemax": WINDOW_END,
    "aria-valuenow": minutes,
    "aria-valuetext": formatMinutesClock(minutes),
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    onKeyDown,
  };

  return (
    <g>
      {pin === "start" ? (
        <circle
          cx={cx}
          cy={cy}
          r={9}
          className="cursor-grab fill-primary stroke-background stroke-2 active:cursor-grabbing"
          {...shared}
        />
      ) : (
        <rect
          x={cx - 8}
          y={cy - 8}
          width={16}
          height={16}
          rx={3}
          className="cursor-grab fill-amber-500 stroke-background stroke-2 active:cursor-grabbing"
          {...shared}
        />
      )}
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        pointerEvents="none"
        className={`text-[8px] font-semibold ${pin === "start" ? "fill-primary-foreground" : "fill-amber-950"}`}
      >
        {pin === "start" ? "S" : "E"}
      </text>
    </g>
  );
}
