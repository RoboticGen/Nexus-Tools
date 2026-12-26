"use client"

import { useRef } from "react"

import { Toolbar } from "@nexus-tools/design-system/components/ui/toolbar"
import { usePaneShape } from "@nexus-tools/design-system/hooks/use-pane-shape"
import { cn } from "@nexus-tools/design-system/lib/utils"

// `title` is omitted from the div props: HTML's `title` is a hover tooltip, ours is the toolbar heading, and an intersection of the two resolves to `ReactNode & string` — a type nothing satisfies.
type PanelProps = Omit<React.ComponentProps<"div">, "title"> & {
  /** Names the toolbar for assistive tech. **The toolbar only renders when this is set** — `role="toolbar"` with no accessible name announces as "toolbar" and nothing else, and these apps put three of them on one screen, so an unnamed one is not worth rendering. */
  toolbarLabel?: string
  /** Left-hand heading in the toolbar. Needs `toolbarLabel`. */
  title?: React.ReactNode
  /** Right-hand toolbar slot. Needs `toolbarLabel`. */
  actions?: React.ReactNode
  /** Buttons kept together as one group right after the title: on the title's row when they fit, on the next row when they don't. Needs `toolbarLabel`. */
  groupActions?: boolean
  /** The app's main panel: solid blue, with its buttons in a cutout. The others are glass. Needs `toolbarLabel`. */
  main?: boolean
  /** The side of a main panel's cutout. */
  cut?: "tl" | "tr"
  children: React.ReactNode
}

/** A small coloured picture before a panel's title. Its colour is its own `bg-`. */
function PanelIcon({ className, ...props }: React.ComponentProps<"span">) {
  return <span aria-hidden="true" className={cn("text-brand-ink mr-2 inline-flex size-6 items-center justify-center rounded-md align-middle [&_svg]:size-4", className)} {...props} />
}

/** The workspace surface shared by every editor-shaped panel: `CodeEditorPanel`, `BlocklyPanel`, `TurtlePanel`, `OutputPanel`. All four opened life as the same eleven Tailwind classes copied four times, which is how the surface drifts — one panel gets a shadow, another keeps a square corner, and the four stop looking like one product. */
function Panel({
  title,
  toolbarLabel,
  actions,
  groupActions,
  main = false,
  cut = "tr",
  children,
  className,
  ...props
}: PanelProps) {
  const ref = useRef<HTMLDivElement>(null)
  usePaneShape(ref)
  return (
    <div
      // Only the main panel has a shape to draw.
      ref={main ? ref : undefined}
      data-slot="panel"
      className={cn(
        "flex flex-col",
        // No blur or shadow: behind it are only soft glows, it would be redrawn with every frame of the 3D world, and a resizable column crops the shadow.
        main ? "relative rounded-[2rem]" : "glass bg-muted/40 overflow-hidden rounded-3xl p-2 shadow-none backdrop-filter-none",
        className
      )}
      {...props}
    >
      {main && <div aria-hidden="true" className="bg-pane absolute inset-0 rounded-[2rem] [clip-path:var(--shape)]" />}
      {toolbarLabel && (
        <Toolbar label={toolbarLabel} title={title} groupActions={groupActions} cutout={main ? cut : undefined} size="sm" className={main ? "relative" : undefined}>
          {actions}
        </Toolbar>
      )}
      <div className={cn("flex flex-1 flex-col overflow-hidden", toolbarLabel && "bg-paper rounded-xl", main && "relative m-2.5 mt-2 rounded-3xl")}>{children}</div>
    </div>
  )
}

export { Panel, PanelIcon }
export type { PanelProps }
