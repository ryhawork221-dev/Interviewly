"use client";

function normalizeExternalHref(raw: string): string {
  const t = raw.trim();
  if (!t) return "#";
  if (/^(https?:|mailto:)/i.test(t)) return t;
  return `https://${t}`;
}

/** Default look when `detailLink` is set: blue tag / pill. */
const PROFILE_LINK_TAG_CLASS =
  "inline-flex max-w-full items-center truncate rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 no-underline shadow-sm transition-colors hover:border-blue-400 hover:bg-blue-100 hover:text-blue-900 dark:border-blue-700/90 dark:bg-blue-950/55 dark:text-blue-100 dark:hover:border-blue-500 dark:hover:bg-blue-900/70 dark:hover:text-blue-50";

/**
 * Renders profile name as a blue tag link when `detailLink` is set; otherwise plain text.
 * `className` applies only when there is no link (plain span).
 * `linkClassName` is merged onto the tag link (optional extra classes).
 */
export function ProfileNameLink({
  profileId,
  label,
  detailLink,
  className = "",
  linkClassName = "",
  onLinkClick,
}: {
  profileId: string;
  label: string;
  detailLink?: string | null;
  className?: string;
  linkClassName?: string;
  onLinkClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const text = (label?.trim() || profileId).trim() || "—";
  const raw = detailLink?.trim();
  if (!raw) {
    return <span className={className}>{text}</span>;
  }
  const href = normalizeExternalHref(raw);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={[PROFILE_LINK_TAG_CLASS, linkClassName].filter(Boolean).join(" ")}
      onClick={onLinkClick}
    >
      {text}
    </a>
  );
}
