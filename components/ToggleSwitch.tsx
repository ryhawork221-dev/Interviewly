"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ToggleSwitchOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  title?: string;
};

interface ToggleSwitchProps<T extends string> {
  value: T;
  options: readonly [ToggleSwitchOption<T>, ToggleSwitchOption<T>];
  onChange?: (value: T) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}

export function ToggleSwitch<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
  size = "md",
  className,
  "aria-label": ariaLabel,
}: ToggleSwitchProps<T>) {
  const buttonSize = size === "sm" ? "icon-xs" : "icon-sm";
  const interactive = Boolean(onChange) && !disabled;

  return (
    <div
      className={cn(
        "inline-flex rounded-md border border-border bg-background p-px",
        className,
      )}
      role={interactive ? "group" : undefined}
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Button
            key={option.value}
            type="button"
            variant={selected ? "default" : "ghost"}
            size={buttonSize}
            disabled={!interactive}
            onClick={() => onChange?.(option.value)}
            title={option.title ?? option.label}
            aria-label={option.label}
            aria-pressed={selected}
            className={cn(
              "gap-1",
              !selected && "text-muted-foreground",
              option.icon == null && "px-2.5",
            )}
          >
            {option.icon}
            {option.icon == null ? (
              <span className="text-xs font-medium">{option.label}</span>
            ) : (
              <span className="sr-only">{option.label}</span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
