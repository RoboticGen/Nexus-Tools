"use client"

import { ListIndentDecrease, ListIndentIncrease, Puzzle } from "lucide-react"
import * as React from "react"

import { Button } from "@nexus-tools/design-system/components/ui/button"
import { Panel, PanelIcon, type PanelProps } from "@nexus-tools/design-system/components/ui/panel"

/** The slice of a Blockly `WorkspaceSvg` the panel's controls use, so this package stays Blockly-free. */
type ToolboxWorkspace = {
  getToolbox(): { setVisible(visible: boolean): void; clearSelection(): void } | null
  resize(): void
  scale: number
  options: { zoomOptions: { minScale: number; maxScale: number } }
  /** Blockly's zoom buttons. */
  zoomControls_?: object | null
  setScale(scale: number): void
  scroll(x: number, y: number): void
  getMetrics(): { viewWidth: number; viewHeight: number }
  getBlocksBoundingBox(): { top: number; bottom: number; left: number; right: number }
}

type BlocklyPanelProps = Omit<React.ComponentProps<"div">, "title"> & Pick<PanelProps, "main"> & {
  /** Title shown in the toolbar. */
  title?: React.ReactNode
  /** Buttons kept together as one group right after the title: on the title's row when they fit, on the next row when they don't. (Passed to `Panel`.) */
  groupActions?: boolean
  /** Names the toolbar for assistive tech. */
  toolbarLabel?: string
  /** Action buttons — Import, Export. */
  actions?: React.ReactNode
  /** The injected workspace; when set, a button on the canvas above the home button hides and shows its category list. */
  workspace?: ToolboxWorkspace | null
  /** The Blockly workspace surface — slot. */
  children: React.ReactNode
}

/** Marks the group shrink() wraps a Blockly control's drawing in. */
const SCALED = "[data-slot=blockly-control-scale]"
/** Space between the zoom buttons and the canvas's right edge, the same as the home button leaves around the blocks. */
const ZOOM_EDGE_GAP = 16
/** Blockly's trash can and zoom buttons are drawn at this scale: the trash can is about 40 px wide, each button 27 px. */
const CONTROL_SCALE = 0.85
/** Gap between zoom in and zoom out, before scaling; Blockly's default is 2. */
const ZOOM_GAP = 8
/** How far right of Blockly's spot the controls sit, in px. */
const NUDGE_RIGHT = 10
/** The boxes Blockly lays its controls out in: the trash can, and the home / zoom in / zoom out column. */
const TRASH_BOX = { width: 47, height: 60 }
/** Blockly's zoom icons are 32 px; its focus ring sits evenly around each, 40 px across. */
const ZOOM_ICON = 32
const ZOOM_RING = 40
/** Blockly's gap above its zoom column and between home and zoom in (LARGE_SPACING). */
const ZOOM_LARGE_GAP = 11
const ZOOM_BOX = { width: ZOOM_ICON, height: ZOOM_ICON + ZOOM_LARGE_GAP + ZOOM_ICON + ZOOM_GAP + ZOOM_ICON }
/** Space left around the blocks by the home button. */
const HOME_MARGIN = 16

/**
 * Home: zoom so every block fits the visible area (clamped to the workspace's min and max zoom,
 * as Blockly's own zoomToFit is), then scroll so the blocks start at the top left.
 */
function goHome(workspace: ToolboxWorkspace) {
  const box = workspace.getBlocksBoundingBox()
  const width = box.right - box.left
  const height = box.bottom - box.top
  if (width <= 0 || height <= 0) return
  const { viewWidth, viewHeight } = workspace.getMetrics()
  const { minScale, maxScale } = workspace.options.zoomOptions
  const fit = Math.min((viewWidth - 2 * HOME_MARGIN) / width, (viewHeight - 2 * HOME_MARGIN) / height)
  workspace.setScale(Math.min(maxScale, Math.max(minScale, fit)))
  workspace.scroll(HOME_MARGIN - box.left * workspace.scale, HOME_MARGIN - box.top * workspace.scale)
}

/**
 * Draws one of Blockly's own controls smaller. Its drawing moves into a scaled group,
 * bottom-centred in the box Blockly positions, so Blockly keeps placing and running it as before.
 * `drop` moves it down by that many px (the zoom column follows the smaller trash can).
 */
function shrink(group: Element | null | undefined, box: { width: number; height: number }, drop = 0) {
  // Already done (the effect can run again): the group is the wrapper itself, or holds one.
  if (!group || group.matches(SCALED) || group.querySelector(`:scope > ${SCALED}`)) return
  const scaled = document.createElementNS("http://www.w3.org/2000/svg", "g")
  scaled.setAttribute("data-slot", "blockly-control-scale") // matched by SCALED
  while (group.firstChild) scaled.appendChild(group.firstChild)
  const dx = (box.width * (1 - CONTROL_SCALE)) / 2 + NUDGE_RIGHT
  const dy = box.height * (1 - CONTROL_SCALE) + drop
  scaled.setAttribute("transform", `translate(${dx} ${dy}) scale(${CONTROL_SCALE})`)
  group.appendChild(scaled)
}

/**
 * Sets the gap between Blockly's zoom in and zoom out buttons. Typed private in Blockly, but a
 * plain property it reads on every layout; Blockly has no option for it. If a Blockly update
 * renames it, the gap is simply Blockly's default again. A plain function, not inline in the
 * hook: it changes a Blockly object, which React's rules keep out of hooks' own code.
 */
function widenZoomGap(workspace: ToolboxWorkspace) {
  if (!workspace.zoomControls_) return
  Object.assign(workspace.zoomControls_, { SMALL_SPACING: ZOOM_GAP })
  workspace.resize() // Blockly lays its buttons out again with the new gap
}

/** Moves one of shrink()'s scaled groups sideways by `shift` px, on top of its own transform. */
function shiftRight(scaled: Element, shift: number) {
  scaled.setAttribute("transform", `translate(${shift} 0) ${scaled.getAttribute("transform") ?? ""}`)
}

/**
 * Moves Blockly's zoom column sideways so its buttons end ZOOM_EDGE_GAP px from the canvas's right
 * edge, then centres the trash can under them. Measured rather than computed: Blockly's own margin
 * depends on its scrollbar settings. Blockly keeps both a fixed distance from the right edge, so
 * measuring once is enough. Moves the scaled groups from shrink(), not Blockly's own groups:
 * Blockly rewrites those positions on every resize.
 */
function alignControls(surface: HTMLElement) {
  const zoom = surface.querySelector(".blocklyZoomReset")?.closest(SCALED)
  const trash = surface.querySelector(".blocklyTrash")?.querySelector(SCALED)
  // Blockly's focus rings sit evenly around each icon (40 px around a 32 px zoom icon, 55 px around the 47 px trash can).
  const zoomRing = surface.querySelector(".blocklyZoomIn .blocklyFocusRing")
  const trashRing = surface.querySelector(".blocklyTrash .blocklyFocusRing")
  const canvas = surface.querySelector(".blocklyMainBackground")
  if (!zoom || !trash || !zoomRing || !trashRing || !canvas) return
  const zoomBox = zoomRing.getBoundingClientRect()
  if (zoomBox.width === 0) return // hidden (another editor tab is open): nothing to measure
  const zoomShift = canvas.getBoundingClientRect().right - ZOOM_EDGE_GAP - (zoomBox.right - ((ZOOM_RING - ZOOM_ICON) / 2 / ZOOM_RING) * zoomBox.width)
  shiftRight(zoom, zoomShift)
  const trashBox = trashRing.getBoundingClientRect()
  const zoomCentre = zoomBox.left + zoomBox.width / 2 + zoomShift
  shiftRight(trash, zoomCentre - (trashBox.left + trashBox.width / 2))
}

/** Blockly's zoom buttons and trash can, smaller, with the home button fitting the blocks top-left instead of Blockly's reset. */
function useBlocklyControls(workspace: ToolboxWorkspace | null | undefined, surface: HTMLElement | null) {
  React.useEffect(() => {
    if (!workspace || !surface) return
    widenZoomGap(workspace)
    shrink(surface.querySelector(".blocklyTrash"), TRASH_BOX)
    shrink(surface.querySelector(".blocklyZoomReset")?.parentElement, ZOOM_BOX, TRASH_BOX.height * (1 - CONTROL_SCALE))
    // Next frame: Blockly has laid its controls out with the new gap by then.
    const frame = requestAnimationFrame(() => alignControls(surface))

    // Capture phase: runs before Blockly's own handler on the button, which would reset to the start zoom and centre.
    const isHome = (event: Event) => event.target instanceof Element && event.target.closest(".blocklyZoomReset")
    const onPointerDown = (event: PointerEvent) => {
      if (!isHome(event)) return
      event.stopPropagation()
      event.preventDefault()
      goHome(workspace)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isHome(event) || (event.key !== "Enter" && event.key !== " ")) return
      event.stopPropagation()
      event.preventDefault()
      goHome(workspace)
    }
    surface.addEventListener("pointerdown", onPointerDown, true)
    surface.addEventListener("keydown", onKeyDown, true)
    return () => {
      cancelAnimationFrame(frame)
      surface.removeEventListener("pointerdown", onPointerDown, true)
      surface.removeEventListener("keydown", onKeyDown, true)
    }
  }, [workspace, surface])
}

/** Gap between the toolbox button and the home button under it: Blockly's own large gap, scaled like the controls. */
const TOGGLE_GAP = ZOOM_LARGE_GAP * CONTROL_SCALE

/**
 * Where the toolbox button goes: centred above Blockly's home button, the same size as its icon.
 * Measured from the home button's focus ring (Blockly draws it evenly around the 32 px icon, 40 px
 * across). Blockly keeps its controls a fixed distance from the canvas's bottom right, so the
 * result is kept as right/bottom offsets. null while the controls aren't drawn or the panel is hidden.
 */
function measureToggle(surface: HTMLElement): { right: number; bottom: number; size: number } | null {
  const ring = surface.querySelector(".blocklyZoomReset .blocklyFocusRing")
  if (!ring) return null
  const box = ring.getBoundingClientRect()
  if (box.width === 0) return null
  const area = surface.getBoundingClientRect()
  const size = (box.width * ZOOM_ICON) / ZOOM_RING
  const centreX = box.left + box.width / 2
  const top = box.top + box.height / 2 - size / 2
  return { right: area.right - centreX - size / 2, bottom: area.bottom - (top - TOGGLE_GAP), size }
}

/**
 * Shows and hides the category list. Sits on the canvas, above the home button, drawn like
 * Blockly's own controls (a faint outlined circle that strengthens on hover), so it goes away with
 * the Blocks panel (e.g. when an app switches to its Python editor).
 */
function ToolboxToggle({ workspace, surface }: { workspace: ToolboxWorkspace; surface: HTMLElement }) {
  const [open, setOpen] = React.useState(true)
  // A new workspace starts with its toolbox shown; reset during render rather than in an effect.
  const [shownFor, setShownFor] = React.useState(workspace)
  if (shownFor !== workspace) {
    setShownFor(workspace)
    setOpen(true)
  }

  const [place, setPlace] = React.useState<ReturnType<typeof measureToggle>>(null)
  React.useEffect(() => {
    const update = () => setPlace((prev) => {
      const next = measureToggle(surface)
      if (!next) return prev
      return prev && prev.right === next.right && prev.bottom === next.bottom && prev.size === next.size ? prev : next
    })
    // Two frames: useBlocklyControls shrinks and aligns the controls in the first.
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(update)))
    // Shown again after being hidden, or resized: measure again.
    const observer = new ResizeObserver(() => requestAnimationFrame(update))
    observer.observe(surface)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [workspace, surface])

  const toggle = () => {
    const toolbox = workspace.getToolbox()
    if (!toolbox) return
    toolbox.clearSelection()
    toolbox.setVisible(!open)
    workspace.resize()
    setOpen(!open)
  }

  if (!place) return null
  const label = open ? "Hide block list" : "Show block list"
  const Icon = open ? ListIndentDecrease : ListIndentIncrease
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      aria-expanded={open}
      title={label}
      onClick={toggle}
      style={{ right: place.right, bottom: place.bottom, width: place.size, height: place.size }}
      // Like Blockly's zoom sprites: an outlined circle in the text colour at 0.6, stronger on hover or focus.
      className="text-foreground absolute z-10 rounded-full border-2 border-current bg-transparent p-0 opacity-60 hover:bg-transparent hover:opacity-90 focus-visible:opacity-90 dark:hover:bg-transparent"
    >
      <Icon aria-hidden="true" className="size-[55%]" />
    </Button>
  )
}

/** Panel wrapper for the Blockly visual editor: toolbar → workspace slot. The workspace is a slot: the design system does not depend on Blockly. */
function BlocklyPanel({
  title = (
    <>
      <PanelIcon className="bg-brand-gold">
        <Puzzle />
      </PanelIcon>
      Visual Blocks
    </>
  ),
  toolbarLabel = "Block editor actions",
  actions,
  workspace,
  children,
  ...props
}: BlocklyPanelProps) {
  // State, not a ref: the controls hook needs the element once it exists.
  const [surface, setSurface] = React.useState<HTMLDivElement | null>(null)
  useBlocklyControls(workspace, surface)
  return (
    <Panel
      data-slot="blockly-panel"
      toolbarLabel={toolbarLabel}
      title={title}
      actions={actions}
      {...props}
    >
      <div ref={setSurface} className="relative h-full min-h-0 w-full">
        {children}
        {workspace && surface && <ToolboxToggle workspace={workspace} surface={surface} />}
      </div>
    </Panel>
  )
}

export { BlocklyPanel }
export type { BlocklyPanelProps }
