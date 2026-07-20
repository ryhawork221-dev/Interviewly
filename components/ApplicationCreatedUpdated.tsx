"use client";

import { format } from "date-fns";
import { cn } from "@/lib/utils";

function formatApplicationDateShort(iso: string | undefined): string {
  if (!iso) return "—";
  return format(new Date(iso), "MM/dd/yy");
}

interface ApplicationCreatedUpdatedProps {
  createdAt?: string;
  updatedAt?: string;
  className?: string;
}

export function ApplicationCreatedUpdated({
  createdAt,
  updatedAt,
  className = "",
}: ApplicationCreatedUpdatedProps) {
  return (
    <span className={cn("block truncate text-muted-foreground", className)}>
      {formatApplicationDateShort(createdAt)} - {formatApplicationDateShort(updatedAt)}
    </span>
  );
}
