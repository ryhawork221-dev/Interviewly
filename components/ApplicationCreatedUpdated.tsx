"use client";

import { format } from "date-fns";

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
    <span className={["whitespace-nowrap text-zinc-600 dark:text-zinc-400", className].join(" ")}>
      {formatApplicationDateShort(createdAt)} - {formatApplicationDateShort(updatedAt)}
    </span>
  );
}
