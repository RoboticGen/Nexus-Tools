import { Separator } from "@nexus-tools/design-system/components/ui/separator"
import { cn } from "@nexus-tools/design-system/lib/utils"

// `title` is omitted from the div props: HTML's `title` is a hover tooltip and is typed `string`, so intersecting it with ours resolves to `ReactNode & string` — a type no caller can satisfy with an element.
type ToolbarProps = Omit<React.ComponentProps<"div">, "title"> & {
  /** Names the toolbar for assistive tech. Required — see below. */
  label: string
  /** Left-hand heading, e.g. "Python code". */
  title?: React.ReactNode
  /** Right-hand slot. Buttons go here. */
  children?: React.ReactNode
  /** The bar of a main `Panel`: the buttons stand on an island in the cutout at its top left or right, on more rows when there is no room beside the title. */
  cutout?: "tl" | "tr"
  size?: "sm" | "default"
}

/** Action row above a panel or editor. */
function Toolbar({
  label,
  title,
  cutout,
  children,
  size = "default",
  className,
  ...props
}: ToolbarProps) {
  return (
    <div
      data-slot="toolbar"
      role="toolbar"
      aria-label={label}
      aria-orientation="horizontal"
      className={cn(
        "flex shrink-0 items-center gap-2",
        cutout ? cn("min-h-12.5 gap-0", cutout === "tl" && "flex-row-reverse") : cn("flex-wrap justify-end gap-1.5 px-1", size === "sm" ? "min-h-9 pb-1.5" : "min-h-11 py-1.5"),
        className
      )}
      {...props}
    >
      {cutout ? (
        <>
          {/* A title that is a button stands in the middle of the blue around it, which goes on below this bar. */}
          <div className="grow self-center truncate py-2 pr-1 pl-4 text-sm font-medium text-white has-[>[data-slot=button]]:px-1 has-[>[data-slot=button]]:pt-4 has-[>[data-slot=button]]:text-center">{title}</div>
          {/* Its buttons wrap before the title gives way. Hidden, not left out, without buttons: the pane then sees it go, and closes its cutout. */}
          <div data-cut={cutout} className={cn("shrink-1000000 self-start pb-2", cutout === "tl" ? "pr-2" : "pl-2", !children && "hidden")}>
            {/* Each row stands on glass of its own, drawn by `usePaneShape`: the rows are 8px apart with 7px of glass around them. */}
            <div className={cn("text-foreground relative isolate flex flex-wrap items-center data-flip:flex-wrap-reverse gap-x-1.5 gap-y-5.5 rounded-[18px] p-[7px]", cutout === "tr" && "justify-end")}>
              <div aria-hidden="true" className="glass bg-muted/40 absolute inset-0 -z-10 border-0 shadow-none backdrop-filter-none [clip-path:var(--rows)]" />
              <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible">
                <path fill="none" stroke="rgb(255 255 255 / var(--glass-edge))" />
              </svg>
              {children}
            </div>
          </div>
        </>
      ) : (
        <>
          {title && (
            // Line height, not flex, so a long title still truncates with an ellipsis.
            <span className={cn("text-foreground mr-auto truncate text-sm font-medium", size === "sm" ? "leading-7" : "leading-8")}>
              {title}
            </span>
          )}
          {/* One by one after the title: those without room beside it go to the next row. */}
          {children}
        </>
      )}
    </div>
  )
}

/** Visual divider between groups of controls in a `Toolbar`. */
function ToolbarSeparator({ className, ...props }: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="toolbar-separator"
      orientation="vertical"
      // Decorative: the grouping is visual, and Radix's Separator already sets aria-hidden when `decorative`. Announcing it would just add noise between two buttons.
      decorative
      className={cn("mx-0.5 !h-5", className)}
      {...props}
    />
  )
}

export { Toolbar, ToolbarSeparator }
