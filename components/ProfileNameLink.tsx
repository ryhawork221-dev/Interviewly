"use client";

import { Badge } from "@/components/ui/badge";
import {
  profileBadgeStyle,
  resolveProfileColor,
} from "@/lib/profileTimelineColor";
import { cn } from "@/lib/utils";

function normalizeExternalHref(raw: string): string {
  const t = raw.trim();
  if (!t) return "#";
  if (/^(https?:|mailto:)/i.test(t)) return t;
  return `https://${t}`;
}

/**
 * Profile name as a colored badge. Links when `detailLink` is set.
 * `color` is `#RRGGBB`; falls back to a stable palette from `profileId`.
 */
export function ProfileNameLink({
  profileId,
  label,
  detailLink,
  color,
  className = "",
  linkClassName = "",
  onLinkClick,
}: {
  profileId: string;
  label: string;
  detailLink?: string | null;
  color?: string | null;
  className?: string;
  linkClassName?: string;
  onLinkClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const text = (label?.trim() || profileId).trim() || "—";
  const hex = resolveProfileColor(profileId, color);
  const style = profileBadgeStyle(hex);
  const raw = detailLink?.trim();

  if (!raw) {
    return (
      <Badge
        variant="outline"
        style={style}
        className={cn("max-w-full truncate border font-medium no-underline", className)}
        title={text}
      >
        {text}
      </Badge>
    );
  }

  const href = normalizeExternalHref(raw);
  return (
    <Badge
      variant="outline"
      style={style}
      className={cn(
        "max-w-full truncate border font-medium no-underline hover:opacity-90",
        linkClassName,
        className,
      )}
      render={
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onLinkClick} />
      }
      title={text}
    >
      {text}
    </Badge>
  );
}
