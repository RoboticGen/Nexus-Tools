import { Panel } from "@nexus-tools/design-system/components/ui/panel"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@nexus-tools/design-system/components/ui/tabs"

type TabbedPanelTab = {
  id: string
  label: React.ReactNode
  disabled?: boolean
  content: React.ReactNode
}

type TabbedPanelProps = Omit<React.ComponentProps<"div">, "title" | "defaultValue"> & {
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
  ...props
}: TabbedPanelProps) {
  return (
    <Panel data-slot="tabbed-panel" {...props}>
      <Tabs
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <TabsList
          variant="line"
          data-keep-together={keepTabsTogether ? "" : undefined}
          className="border-border shrink-0 justify-start rounded-none border-b px-2"
        >
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} disabled={tab.disabled}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {tabs.map((tab) => (
          <TabsContent
            key={tab.id}
            value={tab.id}
            forceMount={keepMounted ? true : undefined}
            className="m-0 flex flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
          >
            {tab.content}
          </TabsContent>
        ))}
      </Tabs>
    </Panel>
  )
}

export { TabbedPanel }
export type { TabbedPanelProps, TabbedPanelTab }
