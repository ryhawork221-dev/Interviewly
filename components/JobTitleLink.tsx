"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Renders job title as an external link when `link` is set; otherwise plain text.
 */
export function JobTitleLink({
  title,
  link,
  className = "text-foreground",
  linkClassName = "",
  onLinkClick,
}: {
  title?: string | null;
  link?: string | null;
  className?: string;
  linkClassName?: string;
  onLinkClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const label = title?.trim() || "—";
  const href = link?.trim();
  if (href) {
    return (
      <Badge
        variant="link"
        className={cn(
          "h-auto max-w-full truncate p-0 text-sm font-medium",
          linkClassName
        )}
        title={label === "—" ? href : label}
        render={
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onLinkClick} />
        }
      >
        {label === "—" ? "Open posting" : label}
      </Badge>
    );
  }
  return (
    <span className={cn("block truncate", className)} title={label}>
      {label}
    </span>
  );
}
