import { GripVertical } from "lucide-react"
import {
  Panel,
  PanelGroup,
  PanelResizeHandle,
  type ImperativePanelHandle,
  type PanelGroupProps,
  type PanelResizeHandleProps,
} from "react-resizable-panels"

import { cn } from "@nexus-tools/design-system/lib/utils"

/** Draggable split panes. */
function ResizablePanelGroup({ className, ...props }: PanelGroupProps) {
  return (
    <PanelGroup
      data-slot="resizable-panel-group"
      className={cn(
        "flex h-full w-full data-[panel-group-direction=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

// The library's own Panel props, `ref` included: React 19 passes it through as a prop, so a
// caller can hold the panel's handle (collapse, expand, resize). `PanelProps` alone has no `ref`.
function ResizablePanel({ ...props }: React.ComponentProps<typeof Panel>) {
  return <Panel data-slot="resizable-panel" {...props} />
}

type ResizableHandleProps = PanelResizeHandleProps & {
  /** Shows the grip glyph. Off by default — most splitters are a bare line. */
  withHandle?: boolean
}

/** The draggable divider between two `ResizablePanel`s. `role="separator"` and `aria-valuenow` come from the library itself; this only supplies the visual line and the focus ring. */
function ResizableHandle({ withHandle, className, ...props }: ResizableHandleProps) {
  return (
    <PanelResizeHandle
      data-slot="resizable-handle"
      className={cn(
        "bg-border dark:bg-white/18 relative flex w-px items-center justify-center",
        "after:absolute after:inset-y-0 after:left-1/2 after:w-4 after:-translate-x-1/2",
        "focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:outline-none",
        "data-[panel-group-direction=vertical]:h-px data-[panel-group-direction=vertical]:w-full",
        "data-[panel-group-direction=vertical]:after:left-0 data-[panel-group-direction=vertical]:after:h-4",
        "data-[panel-group-direction=vertical]:after:w-full data-[panel-group-direction=vertical]:after:translate-x-0 data-[panel-group-direction=vertical]:after:-translate-y-1/2",
        className
      )}
      {...props}
    >
      {withHandle && (
        <div className="bg-border z-10 flex h-5 w-3 items-center justify-center rounded-full">
          <GripVertical className="size-2.5" aria-hidden="true" />
        </div>
      )}
    </PanelResizeHandle>
  )
}

export { ResizablePanelGroup, ResizablePanel, ResizableHandle }
export type { ImperativePanelHandle }
