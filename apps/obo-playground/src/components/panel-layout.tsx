"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type ImperativePanelHandle,
} from "@nexus-tools/design-system/components/ui/resizable";
import { PHONE_QUERY, useMediaQuery } from "@nexus-tools/design-system/hooks/use-media-query";
import {
  PanelBottom,
  PanelBottomDashed,
  PanelLeft,
  PanelLeftDashed,
  PanelRight,
  PanelRightDashed,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

/*
  The workspace with three panels that can be hidden: left (the code editors), right (the
  dashboard) and bottom (tools, under the simulation). Left and right run full height; the
  bottom panel lives in the middle column, so it sits between whichever side panels are open
  and spreads under them when they are hidden. Built only from design-system parts so it can
  move into the package later.
*/

export type PanelSide = "left" | "bottom" | "right";
type Shown = Record<PanelSide, boolean>;

/** Size (% of the row or column) a panel opens at the first time; afterwards it reopens at its last size. */
const OPEN_SIZE: Record<PanelSide, number> = { left: 33, bottom: 30, right: 22 };
/**
 * The smallest a side panel can be and still be usable, in px (left and right: width; bottom: height).
 * Dragging stops there; only the header buttons hide a panel. The library sizes in %, so these are
 * converted as the window resizes. right: the sensor rows keep label, bar and number on one line from
 * 15rem (dashboard.tsx, a container query): 240px plus the panel's padding, border and the dashboard's
 * scrollbar, so the bars never drop under the text.
 */
const MIN_PX: Record<PanelSide, number> = { left: 340, bottom: 170, right: 292 };
/** A minimum never takes more than this % of the row or column, so the simulation keeps room on small screens. */
const MAX_MIN_PERCENT = 40;

function minPercent(side: PanelSide, total: number, contentPx = 0): number {
  if (total <= 0) return { left: 15, bottom: 10, right: 12 }[side]; // before the first measurement
  // The library keeps sizes to one decimal place and would round a minimum down, leaving the panel up to
  // a pixel narrower than its content (a tab row then touched the border). Round up to the next 0.1%.
  return Math.min(MAX_MIN_PERCENT, Math.ceil((Math.max(MIN_PX[side], contentPx) / total) * 1000) / 10);
}

/** Groups that must stay on one row: a groupActions toolbar's buttons, or any group marked data-keep-together (also tab rows). */
const KEEP_TOGETHER = '[data-slot="toolbar-actions"], [data-keep-together]';

/**
 * The width a panel needs so no toolbar group that must stay on one row breaks: the widest such group
 * shown in it (KEEP_TOGETHER), plus the toolbar's padding and the space around the toolbar. Hidden editors
 * measure 0, so switching Blocks/Python changes it. 0 while there is nothing to measure.
 */
function useToolbarMinWidth(main: HTMLElement | null, side: "left" | "center" | "right") {
  const [px, setPx] = useState(0);
  useEffect(() => {
    const panel = main?.querySelector<HTMLElement>(`[data-panel-id="${side}"]`);
    if (!panel) return;
    const measure = () => {
      let need = 0;
      const panelWidth = panel.getBoundingClientRect().width;
      for (const row of panel.querySelectorAll<HTMLElement>(KEEP_TOGETHER)) {
        // Natural width (the row doesn't wrap or shrink), unrounded: offsetWidth would drop the fraction.
        const width = row.getBoundingClientRect().width;
        // A toolbar group sits inside a padded toolbar. A row outside one (a tab row) carries its own
        // padding, so only what is around its container counts.
        const toolbar = row.closest<HTMLElement>('[data-slot="toolbar"]');
        const container = toolbar ?? row.parentElement;
        if (!width || !container) continue;
        const style = getComputedStyle(container);
        const padding = toolbar ? parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) : 0;
        // Around the container: the panel's padding and the editor's or card's border.
        const around = panelWidth - container.getBoundingClientRect().width;
        need = Math.max(need, Math.ceil(width + padding + Math.max(0, around)));
      }
      setPx((prev) => (prev === need ? prev : need));
    };
    // Showing or hiding an editor resizes its row (to or from 0), so resize observers cover Blocks/Python.
    const resize = new ResizeObserver(measure);
    let rows: HTMLElement[] = [];
    const collect = () => {
      const found = [...panel.querySelectorAll<HTMLElement>(KEEP_TOGETHER)];
      if (found.length === rows.length && found.every((row, i) => row === rows[i])) return;
      rows = found;
      resize.disconnect();
      resize.observe(panel);
      for (const row of rows) resize.observe(row);
      measure();
    };
    // Editors mount late (Blockly loads dynamically). They also rewrite their own DOM constantly, so
    // look for new rows at most once a frame.
    let frame = 0;
    const mutations = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), collect()));
    });
    mutations.observe(panel, { childList: true, subtree: true });
    collect();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [main, side]);
  return px;
}

/** The element's size, kept current with a ResizeObserver. */
function useBoxSize<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, size, element] as const;
}

const LABEL: Record<PanelSide, string> = { left: "code panel", bottom: "bottom panel", right: "sensors, track builder and device files panel" };
const ICON = {
  left: { shown: PanelLeft, hidden: PanelLeftDashed },
  bottom: { shown: PanelBottom, hidden: PanelBottomDashed },
  right: { shown: PanelRight, hidden: PanelRightDashed },
};

/** Which panels are shown, and a toggle for each. Shared by `PanelLayout` and `PanelToggles`. */
export function usePanelLayout() {
  // Server render and first paint assume a desktop; phones switch right after hydration (as WorkspaceLayout does).
  const isPhone = useMediaQuery(PHONE_QUERY);
  // On a desktop the panels report their own state (onCollapse/onExpand, also on load, after the
  // saved layout is restored), so this only holds until then.
  const [shown, setShown] = useState<Shown>({ left: true, bottom: false, right: true });
  const left = useRef<ImperativePanelHandle>(null);
  const bottom = useRef<ImperativePanelHandle>(null);
  const right = useRef<ImperativePanelHandle>(null);
  const refs = { left, bottom, right };

  const setSide = useCallback((side: PanelSide, value: boolean) => setShown((s) => ({ ...s, [side]: value })), []);

  const toggle = (side: PanelSide) => {
    const panel = refs[side].current;
    // Phones stack the panels instead of resizing them, so there is no panel to collapse.
    if (isPhone || !panel) return setSide(side, !shown[side]);
    if (panel.isCollapsed()) panel.expand(OPEN_SIZE[side]);
    else panel.collapse();
  };

  return { isPhone, shown, toggle, refs, setSide };
}

type Layout = ReturnType<typeof usePanelLayout>;

/** The three show/hide buttons, for the app header. Solid icon: the panel is shown; dashed: hidden. */
export function PanelToggles({ layout }: { layout: Layout }) {
  return (
    <div role="group" aria-label="Panels" className="flex items-center">
      {(["left", "bottom", "right"] as const).map((side) => {
        const on = layout.shown[side];
        const Icon = on ? ICON[side].shown : ICON[side].hidden;
        const label = `${on ? "Hide" : "Show"} ${LABEL[side]}`;
        return (
          <Button
            key={side}
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-pressed={on}
            title={label}
            onClick={() => layout.toggle(side)}
          >
            <Icon aria-hidden="true" className={on ? "text-brand-teal" : "text-muted-foreground"} />
          </Button>
        );
      })}
    </div>
  );
}

/** The panel's content, padded so an equal 8 px sits on both sides of every resize handle (as WorkspaceColumn does). */
function Area({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-0 min-w-0 flex-col gap-2 p-2 [&>*]:min-h-0 [&>*]:flex-1">{children}</div>;
}

function SidePanel({
  side,
  layout,
  order,
  defaultSize,
  minSize,
  maxSize,
  collapsible,
  children,
}: {
  side: PanelSide;
  layout: Layout;
  order: number;
  defaultSize: number;
  minSize: number;
  maxSize?: number;
  collapsible: boolean;
  children: ReactNode;
}) {
  return (
    <ResizablePanel
      id={side}
      order={order}
      ref={layout.refs[side] as RefObject<ImperativePanelHandle>}
      collapsible={collapsible}
      collapsedSize={0}
      defaultSize={defaultSize}
      minSize={minSize}
      maxSize={maxSize}
      onCollapse={() => layout.setSide(side, false)}
      onExpand={() => layout.setSide(side, true)}
    >
      <Area>{children}</Area>
    </ResizablePanel>
  );
}

/** The drag handle beside a side panel. Hidden with its panel, so no grip or divider is left at the edge; the header buttons bring the panel back. */
function SideHandle({ shown, onDragging }: { shown: boolean; onDragging: (dragging: boolean) => void }) {
  return (
    <ResizableHandle
      withHandle
      disabled={!shown}
      onDragging={onDragging}
      className={shown ? undefined : "hidden"}
    />
  );
}

/**
 * The page shell (header, then the panels), replacing WorkspaceLayout on this page. Sizes and
 * hidden panels are saved in the browser (`autoSaveId`), so a reload keeps the layout.
 * Anything in `children` (dialogs and the like) renders outside the panels.
 */
export function PanelLayout({
  layout,
  header,
  left,
  center,
  bottom,
  right,
  rightBottom,
  children,
}: {
  layout: Layout;
  header: ReactNode;
  left: ReactNode;
  center: ReactNode;
  bottom: ReactNode;
  right: ReactNode;
  rightBottom: ReactNode;
  children?: ReactNode;
}) {
  const { shown } = layout;
  const rightColumn = (
    // The sensors get the larger part, as long as the worlds below them have enough.
    <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_min(50%-0.25rem,max(20.75rem,42%))] gap-2">
      {right}
      <div className="min-h-0">{rightBottom}</div>
    </div>
  );
  // The horizontal group fills <main>; the vertical one (simulation over bottom) is as tall as <main>.
  const [mainRef, box, mainEl] = useBoxSize<HTMLElement>();
  const leftToolbarPx = useToolbarMinWidth(mainEl, "left");
  const rightToolbarPx = useToolbarMinWidth(mainEl, "right");
  // The simulation column needs room for Run and Reset on one row.
  const centerToolbarPx = useToolbarMinWidth(mainEl, "center");
  // Sizes are shares of the width left after the two 1px column dividers, not of all of <main>.
  const columnsWidth = Math.max(0, box.width - 2);
  const leftMin = minPercent("left", columnsWidth, leftToolbarPx);
  const rightMin = minPercent("right", columnsWidth, rightToolbarPx);
  // The minimums must fit together, or the library refuses to open a side panel (on a 1024px tablet the
  // three asked for more than the full width, so the code panel's button did nothing). The side panels
  // come first: the simulation gets what's left after both side minimums, but never less than 15%.
  const centerWanted = columnsWidth > 0 ? Math.max(25, (centerToolbarPx / columnsWidth) * 100) : 25;
  const centerMin = Math.max(15, Math.min(centerWanted, 100 - leftMin - rightMin));
  // Keep the initial column sizes valid even when a toolbar needs more than its usual share.
  const leftDefault = Math.max(leftMin, Math.min(OPEN_SIZE.left, 100 - centerMin - rightMin));
  const rightDefault = Math.max(rightMin, Math.min(OPEN_SIZE.right, 100 - centerMin - leftDefault));
  // While a handle is dragged, open panels can't collapse, so the drag stops at their minimum instead of
  // snapping them hidden (the library collapses a collapsible panel dragged halfway below its minimum).
  // Hidden panels stay collapsible: making one non-collapsible would reopen it at its minimum.
  const [dragging, setDragging] = useState<PanelSide | null>(null);
  const collapsible = (side: PanelSide) => !(dragging && shown[side]);
  // Stable callbacks: a changed onDragging must not re-register a handle mid-drag.
  const dragHandles = useMemo(() => {
    const make = (side: PanelSide) => (active: boolean) => setDragging(active ? side : null);
    return { left: make("left"), bottom: make("bottom"), right: make("right") };
  }, []);
  // Each divider moves only the two panels beside it. The library would otherwise pass the rest of a drag
  // on to the next panel once the neighbour hits its minimum (dragging the left divider could push the
  // right one). While one column divider is dragged, the side panel across the simulation is held at its
  // current size, so the drag stops at the simulation's minimum instead.
  const [columns, setColumns] = useState<number[]>([]); // left, center, right, in %
  const held = (side: "left" | "right") => {
    const other = side === "left" ? "right" : "left";
    return dragging === other ? columns[side === "left" ? 0 : 2] : undefined;
  };
  const sideLimits = (side: "left" | "right", min: number) => {
    const size = held(side);
    return size === undefined ? { minSize: min, maxSize: undefined } : { minSize: size, maxSize: size };
  };
  // The library reports a drag's end on pointerup only. On touch screens the browser often cancels the
  // touch instead, which left `dragging` stuck on: the panels stayed non-collapsible and the header's
  // show/hide buttons did nothing. Any release, cancel or lost focus ends the drag.
  useEffect(() => {
    if (!dragging) return;
    const end = () => setDragging(null);
    const events = ["pointerup", "pointercancel", "touchend", "touchcancel", "blur"] as const;
    for (const name of events) window.addEventListener(name, end);
    return () => {
      for (const name of events) window.removeEventListener(name, end);
    };
  }, [dragging]);
  return (
    <div data-slot="panel-layout" className="bg-background text-foreground flex h-dvh flex-col overflow-hidden">
      {header}
      {layout.isPhone ? (
        // Side-by-side panels are too narrow on a phone: stack them full width and let the page scroll.
        // Hidden ones stay mounted (display: none), so the editors keep their state and undo history.
        <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
          {(
            [
              ["left", left],
              ["center", center],
              ["bottom", bottom],
              ["right", rightColumn],
            ] as const
          ).map(([key, content]) => (
            <section
              key={key}
              className={`h-[85dvh] shrink-0 flex-col gap-2 [&>*]:min-h-0 [&>*]:flex-1 ${
                key === "center" || shown[key] ? "flex" : "hidden"
              }`}
            >
              {content}
            </section>
          ))}
        </main>
      ) : (
        <main ref={mainRef} className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <ResizablePanelGroup direction="horizontal" autoSaveId="obo-playground.panels.columns" onLayout={setColumns}>
            <SidePanel side="left" layout={layout} order={1} defaultSize={leftDefault} {...sideLimits("left", leftMin)} collapsible={collapsible("left")}>
              {left}
            </SidePanel>
            <SideHandle shown={shown.left} onDragging={dragHandles.left} />
            <ResizablePanel id="center" order={2} defaultSize={100 - leftDefault - rightDefault} minSize={centerMin}>
              <ResizablePanelGroup direction="vertical" autoSaveId="obo-playground.panels.rows">
                <ResizablePanel id="simulation" order={1} defaultSize={100} minSize={25}>
                  <Area>{center}</Area>
                </ResizablePanel>
                <SideHandle shown={shown.bottom} onDragging={dragHandles.bottom} />
                {/* Starts hidden: size 0 is its collapsed size. */}
                <SidePanel side="bottom" layout={layout} order={2} defaultSize={0} minSize={minPercent("bottom", box.height)} collapsible={collapsible("bottom")}>
                  {bottom}
                </SidePanel>
              </ResizablePanelGroup>
            </ResizablePanel>
            <SideHandle shown={shown.right} onDragging={dragHandles.right} />
            <SidePanel side="right" layout={layout} order={3} defaultSize={rightDefault} {...sideLimits("right", rightMin)} collapsible={collapsible("right")}>
              {rightColumn}
            </SidePanel>
          </ResizablePanelGroup>
        </main>
      )}
      {children}
    </div>
  );
}
