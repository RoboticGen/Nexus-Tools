"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Panel } from "@nexus-tools/design-system/components/ui/panel";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type ImperativePanelHandle,
} from "@nexus-tools/design-system/components/ui/resizable";
import {
  PanelBottom,
  PanelBottomDashed,
  PanelLeft,
  PanelLeftDashed,
  PanelRight,
  PanelRightDashed,
} from "lucide-react";
import { useCallback, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";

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
const LABEL: Record<PanelSide, string> = { left: "code panel", bottom: "bottom panel", right: "sensors panel" };
const ICON = {
  left: { shown: PanelLeft, hidden: PanelLeftDashed },
  bottom: { shown: PanelBottom, hidden: PanelBottomDashed },
  right: { shown: PanelRight, hidden: PanelRightDashed },
};

const PHONE_QUERY = "(max-width: 767px)";
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Which panels are shown, and a toggle for each. Shared by `PanelLayout` and `PanelToggles`. */
export function usePanelLayout() {
  // Server render and first paint assume a desktop; phones switch right after hydration (as WorkspaceLayout does).
  const isPhone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false);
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

/** Placeholder for the bottom panel until it has tools of its own. */
export function EmptyBottomPanel() {
  return (
    <Panel toolbarLabel="Bottom panel" title="Tools" className="h-full">
      <p className="text-muted-foreground flex h-full items-center justify-center p-4 text-center text-sm">
        Nothing here yet. More tools are coming to this panel.
      </p>
    </Panel>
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
  children,
}: {
  side: PanelSide;
  layout: Layout;
  order: number;
  defaultSize: number;
  minSize: number;
  children: ReactNode;
}) {
  return (
    <ResizablePanel
      id={side}
      order={order}
      ref={layout.refs[side] as RefObject<ImperativePanelHandle>}
      collapsible
      collapsedSize={0}
      defaultSize={defaultSize}
      minSize={minSize}
      onCollapse={() => layout.setSide(side, false)}
      onExpand={() => layout.setSide(side, true)}
    >
      <Area>{children}</Area>
    </ResizablePanel>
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
  sidebar,
  children,
}: {
  layout: Layout;
  header: ReactNode;
  left: ReactNode;
  center: ReactNode;
  bottom: ReactNode;
  right: ReactNode;
  /** A fixed rail on the right edge (the device file manager); on a phone it goes last, full width. */
  sidebar?: ReactNode;
  children?: ReactNode;
}) {
  const { shown } = layout;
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
              ["right", right],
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
          {sidebar && <div className="shrink-0 [&>aside]:w-full [&>aside]:rounded-xl [&>aside]:border">{sidebar}</div>}
        </main>
      ) : (
        <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <ResizablePanelGroup direction="horizontal" autoSaveId="obo-playground.panels.columns">
            <SidePanel side="left" layout={layout} order={1} defaultSize={OPEN_SIZE.left} minSize={15}>
              {left}
            </SidePanel>
            <ResizableHandle withHandle />
            <ResizablePanel id="center" order={2} defaultSize={100 - OPEN_SIZE.left - OPEN_SIZE.right} minSize={25}>
              <ResizablePanelGroup direction="vertical" autoSaveId="obo-playground.panels.rows">
                <ResizablePanel id="simulation" order={1} defaultSize={100} minSize={25}>
                  <Area>{center}</Area>
                </ResizablePanel>
                <ResizableHandle withHandle />
                {/* Starts hidden: size 0 is its collapsed size. */}
                <SidePanel side="bottom" layout={layout} order={2} defaultSize={0} minSize={10}>
                  {bottom}
                </SidePanel>
              </ResizablePanelGroup>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <SidePanel side="right" layout={layout} order={3} defaultSize={OPEN_SIZE.right} minSize={12}>
              {right}
            </SidePanel>
          </ResizablePanelGroup>
          {sidebar}
        </main>
      )}
      {children}
    </div>
  );
}
