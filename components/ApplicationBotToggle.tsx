"use client";

function HumanIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <circle cx="12" cy="8" r="3" />
      <path d="M6 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1" strokeLinecap="round" />
    </svg>
  );
}

function RobotIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <rect x="5" y="8" width="14" height="10" rx="2" />
      <path d="M12 8V5" strokeLinecap="round" />
      <circle cx="9" cy="13" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="13" r="1" fill="currentColor" stroke="none" />
      <path d="M9 16h6" strokeLinecap="round" />
      <path d="M3 12h2M19 12h2" strokeLinecap="round" />
    </svg>
  );
}

interface ApplicationBotToggleProps {
  bot: boolean;
  onToggle?: (bot: boolean) => void;
  size?: "sm" | "md";
}

export function ApplicationBotToggle({ bot, onToggle, size = "md" }: ApplicationBotToggleProps) {
  const iconClass = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";
  const padClass = size === "sm" ? "p-1" : "p-1.5";

  const baseBtn =
    "rounded transition-colors disabled:cursor-default " +
    padClass;

  const activeClass =
    "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900";
  const inactiveClass =
    "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800";

  return (
    <div
      className="inline-flex rounded-md border border-zinc-300 bg-white p-0.5 dark:border-zinc-600 dark:bg-zinc-800"
      role={onToggle ? "group" : undefined}
      aria-label={bot ? "Bot application" : "Manual application"}
    >
      <button
        type="button"
        disabled={!onToggle}
        onClick={() => onToggle?.(false)}
        className={[baseBtn, !bot ? activeClass : inactiveClass].join(" ")}
        title="Manual"
        aria-pressed={!bot}
      >
        <HumanIcon className={iconClass} />
      </button>
      <button
        type="button"
        disabled={!onToggle}
        onClick={() => onToggle?.(true)}
        className={[baseBtn, bot ? activeClass : inactiveClass].join(" ")}
        title="Bot"
        aria-pressed={bot}
      >
        <RobotIcon className={iconClass} />
      </button>
    </div>
  );
}
