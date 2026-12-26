"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/** Styled select preserving native form submission and change events. */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-9 min-w-0 rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-2xs outline-none transition-[color,box-shadow,border-color] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-background",
        className
      )}
      {...props}
    />
  )
}

export { NativeSelect }
