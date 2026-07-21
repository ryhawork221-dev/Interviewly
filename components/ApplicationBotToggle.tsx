"use client";

import { ToggleSwitch } from "@/components/ToggleSwitch";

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

  return (
    <ToggleSwitch
      value={bot ? "bot" : "human"}
      options={[
        {
          value: "human",
          label: "Human",
          title: "Manual",
          icon: <HumanIcon className={iconClass} />,
        },
        {
          value: "bot",
          label: "Bot",
          title: "Bot",
          icon: <RobotIcon className={iconClass} />,
        },
      ]}
      onChange={
        onToggle
          ? (value) => onToggle(value === "bot")
          : undefined
      }
      size={size}
      aria-label={bot ? "Bot application" : "Manual application"}
    />
  );
}
