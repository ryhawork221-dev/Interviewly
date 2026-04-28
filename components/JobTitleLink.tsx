"use client";

/**
 * Renders job title as an external link when `link` is set; otherwise plain text.
 */
export function JobTitleLink({
  title,
  link,
  className = "text-zinc-900 dark:text-zinc-100",
  linkClassName = "text-blue-600 hover:underline dark:text-blue-400",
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
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClassName}
        onClick={onLinkClick}
      >
        {label === "—" ? "Open posting" : label}
      </a>
    );
  }
  return <span className={className}>{label}</span>;
}
