import { ConnectionStatus, type ConnectionState } from "@nexus-tools/design-system/components/ui/connection-status"
import { TabbedPanel } from "@nexus-tools/design-system/components/ui/tabbed-panel"
import { Terminal, type TerminalLine } from "@nexus-tools/design-system/components/ui/terminal"

type OutputPanelTab = {
  id: string
  label: string
  /** Force-disables the tab. Device tabs are *not* disabled by default — see below. */
  disabled?: boolean
  /** Requires a connected device. The tab stays reachable; its panel explains what is missing and offers the connect control. */
  requiresDevice?: boolean
  /** Panel body. Omit for the three built-in tabs. */
  content?: React.ReactNode
}

type OutputPanelProps = Omit<React.ComponentProps<"div">, "title" | "defaultValue"> & {
  /** Tabs to show. Default: Output, REPL, Flasher. */
  tabs?: OutputPanelTab[]
  /** Active tab ID. */
  activeTab?: string
  /** Called when a tab is selected. */
  onTabChange?: (tabId: string) => void
  /** Terminal output. */
  output?: string | TerminalLine[]
  /** Docked under the output, e.g. a line to answer the program. */
  outputFooter?: React.ReactNode
  /** Terminal placeholder when output is empty. */
  outputPlaceholder?: string
  /** Terminal label for assistive tech. */
  terminalLabel?: string
  /** Output toolbar actions (e.g. Clear, Stop buttons). */
  outputActions?: React.ReactNode
  /** Connection state for device-dependent tabs. */
  connectionState?: ConnectionState
  /** Connect callback. */
  onConnect?: () => void
  /** Disconnect callback. */
  onDisconnect?: () => void
  /** Disable buttons during flash. */
  busy?: boolean
  /** Content for the REPL tab — slot. */
  replContent?: React.ReactNode
  /** Content for the Flasher tab — slot. */
  flasherContent?: React.ReactNode
}

const OUTPUT_TAB = "output"
const REPL_TAB = "repl"
const FLASHER_TAB = "flasher"

const DEFAULT_TABS: OutputPanelTab[] = [
  { id: OUTPUT_TAB, label: "Output" },
  { id: REPL_TAB, label: "REPL", requiresDevice: true },
  { id: FLASHER_TAB, label: "Flasher", requiresDevice: true },
]

const NEEDS_DEVICE: Record<string, string> = {
  [REPL_TAB]: "Connect your device first to access the REPL.",
  [FLASHER_TAB]: "Connect your device first to flash firmware.",
}

/** Output panel with tabbed views: Output terminal, REPL, and Flasher. */
function OutputPanel({
  tabs = DEFAULT_TABS,
  activeTab = OUTPUT_TAB,
  onTabChange,
  output = "",
  outputFooter,
  outputPlaceholder = "Run your code to see output here.",
  terminalLabel = "Program output",
  outputActions,
  connectionState = "disconnected",
  onConnect,
  onDisconnect,
  busy = false,
  replContent,
  flasherContent,
  ...props
}: OutputPanelProps) {
  const isConnected = connectionState === "connected"

  const builtIn = (tab: OutputPanelTab): React.ReactNode => {
    if (tab.id === REPL_TAB) {
      return (
        replContent ?? (
          <Terminal
            output=""
            placeholder="REPL session will appear here."
            label="REPL session"
            rows={10}
          />
        )
      )
    }
    if (tab.id === FLASHER_TAB) {
      return flasherContent ?? <p className="text-muted-foreground text-sm">Firmware flasher ready.</p>
    }
    return null
  }

  const content = (tab: OutputPanelTab): React.ReactNode => {
    if (tab.requiresDevice === true && !isConnected) {
      return (
        <div className="flex flex-col items-start gap-3 p-4">
          <p className="text-muted-foreground text-sm">
            {NEEDS_DEVICE[tab.id] ?? "Connect your device first to use this tab."}
          </p>
          <ConnectionStatus
            state={connectionState}
            onConnect={onConnect}
            onDisconnect={onDisconnect}
            disabled={busy}
          />
        </div>
      )
    }
    if (tab.id === OUTPUT_TAB) {
      return (
        <>
          <div className="flex-1 overflow-hidden">
            {/* `fill` + `h-full`: the terminal takes the panel's height and scrolls inside it. */}
            <Terminal
              output={output}
              placeholder={outputPlaceholder}
              label={terminalLabel}
              followTail
              fill
              className="h-full"
            />
          </div>
          {outputFooter}
        </>
      )
    }
    return <div className="flex-1 overflow-auto p-3">{tab.content ?? builtIn(tab)}</div>
  }

  return (
    <TabbedPanel
      data-slot="output-panel"
      main
      toolbarLabel="Output actions"
      actions={activeTab === OUTPUT_TAB ? outputActions : undefined}
      value={activeTab}
      onValueChange={onTabChange}
      tabs={tabs.map((tab) => ({ id: tab.id, label: tab.label, disabled: tab.disabled, content: content(tab) }))}
      {...props}
    />
  )
}

export { OutputPanel, DEFAULT_TABS }
export type { OutputPanelProps, OutputPanelTab }
