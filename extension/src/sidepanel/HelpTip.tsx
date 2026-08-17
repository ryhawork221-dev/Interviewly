import type { ReactNode } from "react";
import { CircleHelpIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function HelpTip({
  children,
  label = "Help",
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        delay={200}
        aria-label={label}
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
          className
        )}
      >
        <CircleHelpIcon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        className="max-w-60 text-left leading-snug font-normal whitespace-normal"
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export function WithHelp({
  children,
  help,
  className,
}: {
  children: ReactNode;
  help: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {children}
      <HelpTip>{help}</HelpTip>
    </div>
  );
}
