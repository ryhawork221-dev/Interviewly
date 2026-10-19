"use client";

import { useEffect, useState } from "react";
import { endOfDayKeyIso } from "@/lib/appTimezone";
import { cn } from "@/lib/utils";

function pad2(value: string): string {
  return value.padStart(2, "0");
}

function deadlineInstant(value?: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return endOfDayKeyIso(value);
  return Number.isNaN(Date.parse(value)) ? null : value;
}

function DeadlineDigit({
  value,
  urgent,
  large,
  compact,
}: {
  value: string;
  urgent: boolean;
  large?: boolean;
  compact?: boolean;
}) {
  return (
    <span
      key={value}
      className={cn(
        "block font-mono leading-none font-semibold tabular-nums",
        large ? "text-2xl" : compact ? "text-[10px]" : "text-[13px]",
        urgent ? "text-destructive" : "text-foreground"
      )}
      style={{ animation: "task-digit-in 280ms ease" }}
    >
      {value}
    </span>
  );
}

export function DeadlineCountdown({
  deadline,
  size = "sm",
}: {
  deadline?: string | null;
  size?: "xs" | "sm" | "md";
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const instant = deadlineInstant(deadline);
  if (!instant) return <span className="text-muted-foreground">—</span>;
  const remaining = new Date(instant).getTime() - now;
  const overdue = remaining <= 0;
  const urgent = remaining < 86_400_000;
  const total = overdue ? 0 : Math.floor(remaining / 1000);
  const large = size === "md";
  const compact = size === "xs";
  const parts = [
    { value: String(Math.floor(total / 86400)), label: "days" },
    { value: pad2(String(Math.floor((total % 86400) / 3600))), label: "hrs" },
    { value: pad2(String(Math.floor((total % 3600) / 60))), label: "min" },
    { value: pad2(String(total % 60)), label: "sec" },
  ];
  return (
    <div
      className={cn(
        "inline-flex overflow-hidden rounded-md border bg-muted/30 shadow-sm",
        large && "rounded-lg",
        urgent && "border-destructive/40 bg-destructive/10 shadow-destructive/10",
        overdue && "animate-pulse"
      )}
    >
      {parts.map((part, index) => (
        <div
          key={part.label}
          className={cn(
            "flex flex-col items-center",
            large ? "w-16 px-1 py-2" : compact ? "w-6 px-px py-0.5" : "w-8 px-0.5 py-1",
            index > 0 && "border-l",
            urgent ? "border-destructive/25" : "border-border/70"
          )}
        >
          <span className={cn("block overflow-hidden", large ? "h-8" : compact ? "h-2.5" : "h-[13px]")}>
            <DeadlineDigit value={part.value} urgent={urgent} large={large} compact={compact} />
          </span>
          <span
            className={cn(
              "leading-none tracking-wide uppercase",
              large ? "mt-1 text-[10px]" : compact ? "mt-px text-[7px]" : "mt-0.5 text-[8px]",
              urgent ? "text-destructive/80" : "text-muted-foreground"
            )}
          >
            {large ? part.label : part.label[0]}
          </span>
        </div>
      ))}
    </div>
  );
}
