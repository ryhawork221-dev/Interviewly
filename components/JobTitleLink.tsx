"use client";

import { cn } from "@/lib/utils";

/**
 * Renders job title as an external link when `link` is set; otherwise plain text.
 */
export function JobTitleLink({
  title,
  link,
  className = "text-foreground",
  linkClassName = "",
  wrap = false,
  onLinkClick,
}: {
  title?: string | null;
  link?: string | null;
  className?: string;
  linkClassName?: string;
  /** When true, show the full title with wrapping instead of truncating. */
  wrap?: boolean;
  onLinkClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const label = title?.trim() || "—";
  const href = link?.trim();
  const textClass = wrap
    ? "whitespace-normal break-words"
    : "block truncate";

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onLinkClick}
        title={wrap ? undefined : label === "—" ? href : label}
        className={cn(
          "font-medium text-primary underline-offset-4 hover:underline",
          textClass,
          linkClassName,
          className,
        )}
      >
        {label === "—" ? "Open posting" : label}
      </a>
    );
  }

  return (
    <span
      className={cn(textClass, className)}
      title={wrap ? undefined : label}
    >
      {label}
    </span>
  );
}
