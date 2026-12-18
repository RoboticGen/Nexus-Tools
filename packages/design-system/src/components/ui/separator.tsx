"use client"

import { Separator as SeparatorPrimitive } from "radix-ui"
import * as React from "react"

import { cn } from "@nexus-tools/design-system/lib/utils"

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        // Radix marks the orientation as data-orientation, so match on that: data-horizontal / data-vertical
        // matched nothing, which left every separator 0 px wide (toolbar dividers never showed).
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        className
      )}
      {...props}
    />
  )
}

export { Separator }
