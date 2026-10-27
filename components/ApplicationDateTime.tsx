"use client";

import { format } from "date-fns";
import { cn } from "@/lib/utils";

function formatApplicationDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MM/dd/yy HH:mm:ss");
}

interface ApplicationDateTimeProps {
  value?: string | null;
  className?: string;
}

export function ApplicationDateTime({ value, className = "" }: ApplicationDateTimeProps) {
  const label = formatApplicationDateTime(value);
  return (
    <span
      className={cn(
        "block whitespace-nowrap text-xs tabular-nums text-muted-foreground",
        className,
      )}
      title={label}
    >
      {label}
    </span>
  );
}
