import * as React from "react"
import { cn } from "../../lib/utils"

function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs font-medium text-white/70",
        className
      )}
      {...props}
    />
  )
}

export { Badge }
