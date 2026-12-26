import { Panel, type PanelProps } from "@nexus-tools/design-system/components/ui/panel"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@nexus-tools/design-system/components/ui/tabs"

type TabbedPanelTab = {
  id: string
  label: React.ReactNode
  disabled?: boolean
  content: React.ReactNode
}

type TabbedPanelProps = Omit<React.ComponentProps<"div">, "title" | "defaultValue"> & Pick<PanelProps, "main" | "toolbarLabel" | "actions"> & {
  tabs: TabbedPanelTab[]
  /** Active tab id (controlled). */
  value?: string
  /** Active tab id to start with (uncontrolled). */
  defaultValue?: string
  onValueChange?: (id: string) => void
  /** Keep every tab's content mounted, hidden while inactive, so it keeps its state (scroll, data, refs). */
  keepMounted?: boolean
  /**
   * Mark the tab row `data-keep-together`, so a resizable layout that honours it never makes the panel
   * narrower than the tabs (no clipped labels, even padding on both ends).
   */
  keepTabsTogether?: boolean
}

/** A `Panel` whose body is a row of line tabs, each with a body that fills the panel. Used by `OutputPanel`. */
function TabbedPanel({
  tabs,
  value,
  defaultValue,
  onValueChange,
  keepMounted = false,
  keepTabsTogether = false,
  main,
  ...props
}: TabbedPanelProps) {
  const list = (
    <TabsList
      variant="line"
      data-keep-together={keepTabsTogether ? "" : undefined}
      className="shrink-0 justify-start"
    >
      {tabs.map((tab) => (
        <TabsTrigger key={tab.id} value={tab.id} disabled={tab.disabled} className={main ? "data-[state=inactive]:text-white/75 data-[state=inactive]:hover:text-white" : undefined}>
          {tab.label}
        </TabsTrigger>
      ))}
    </TabsList>
  )
  const contents = tabs.map((tab) => (
      <TabsContent
        key={tab.id}
        value={tab.id}
        forceMount={keepMounted ? true : undefined}
        className="m-0 flex flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        {tab.content}
      </TabsContent>
    ))
  if (main) {
    // The tabs stand where the title of a main panel is.
    return (
      <Tabs value={value} defaultValue={defaultValue} onValueChange={onValueChange} className="contents">
        <Panel data-slot="tabbed-panel" main title={list} {...props}>
          {contents}
        </Panel>
      </Tabs>
    )
  }
  return (
    <Panel data-slot="tabbed-panel" {...props}>
      <Tabs value={value} defaultValue={defaultValue} onValueChange={onValueChange} className="flex flex-1 flex-col overflow-hidden">
        {list}
        {contents}
      </Tabs>
    </Panel>
  )
}

export { TabbedPanel }
export type { TabbedPanelProps, TabbedPanelTab }
