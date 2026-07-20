"use client";

import * as React from "react";
import * as ReactDOM from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ActionBarProps extends React.ComponentProps<"div"> {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  sideOffset?: number;
}

function ActionBar({
  open = false,
  onOpenChange,
  side = "bottom",
  align = "center",
  sideOffset = 16,
  className,
  style,
  children,
  ...props
}: ActionBarProps) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onOpenChange?.(false);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!mounted || !open) return null;

  return ReactDOM.createPortal(
    <div
      role="toolbar"
      aria-orientation="horizontal"
      data-slot="action-bar"
      data-side={side}
      data-align={align}
      className={cn(
        "fixed z-50 flex flex-row items-center gap-2 rounded-lg border bg-card px-2 py-1.5 shadow-lg outline-none",
        "fade-in-0 zoom-in-95 animate-in duration-250 [animation-timing-function:cubic-bezier(0.16,1,0.3,1)]",
        side === "bottom" && "slide-in-from-bottom-4",
        side === "top" && "slide-in-from-top-4",
        className,
      )}
      style={{
        [side]: `${sideOffset}px`,
        ...(align === "center" && {
          left: "50%",
          translate: "-50% 0",
        }),
        ...(align === "start" && { left: `${sideOffset}px` }),
        ...(align === "end" && { right: `${sideOffset}px` }),
        ...style,
      }}
      {...props}
    >
      {children}
    </div>,
    document.body,
  );
}

function ActionBarSelection({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-bar-selection"
      className={cn(
        "flex items-center gap-1 rounded-sm border px-2 py-1 font-medium text-sm tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

function ActionBarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-bar-group"
      className={cn("flex items-center gap-2", className)}
      {...props}
    />
  );
}

function ActionBarItem({
  className,
  variant = "secondary",
  size = "sm",
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      data-slot="action-bar-item"
      variant={variant}
      size={size}
      className={className}
      {...props}
    />
  );
}

function ActionBarClose({
  className,
  onClick,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="action-bar-close"
      className={cn(
        "rounded-xs opacity-70 outline-none hover:opacity-100 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      onClick={onClick}
      {...props}
    />
  );
}

function ActionBarSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-hidden="true"
      data-slot="action-bar-separator"
      className={cn(
        "in-data-[slot=action-bar-selection]:ml-0.5 in-data-[slot=action-bar-selection]:h-4 in-data-[slot=action-bar-selection]:w-px bg-border",
        "h-6 w-px",
        className,
      )}
      {...props}
    />
  );
}

export {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
};
