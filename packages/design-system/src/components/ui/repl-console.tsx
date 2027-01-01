import { RotateCcw, Square, Trash2 } from "lucide-react"

import { Button } from "@nexus-tools/design-system/components/ui/button"
import { CommandLine } from "@nexus-tools/design-system/components/ui/command-line"
import { Terminal } from "@nexus-tools/design-system/components/ui/terminal"
import { Toolbar } from "@nexus-tools/design-system/components/ui/toolbar"
import { cn } from "@nexus-tools/design-system/lib/utils"

type ReplConsoleProps = Omit<React.ComponentProps<"div">, "children" | "title"> & {
  /** REPL scrollback. Newlines preserved — same contract as `Terminal.output`. */
  output?: string
  /** Shown in place of the scrollback while it is empty. */
  placeholder?: string
  /** Names the scrollback region for assistive tech. */
  label?: string
  /** Swaps the prompt glyph to the continuation form, e.g. inside a `def`. */
  continuation?: boolean
  /** Called with the typed line on Enter or Send. The input clears itself. */
  onSend?: (command: string) => void
  /** Ctrl-C — interrupts the running program. */
  onInterrupt?: () => void
  /** Ctrl-D — soft-resets the board. */
  onSoftReset?: () => void
  /** Clears the scrollback. */
  onClear?: () => void
  /** Disables the command line and every toolbar button, e.g. while disconnected. */
  disabled?: boolean
}

/** Interactive MicroPython REPL: scrollback, a command line, and the interrupt/reset/clear controls a REPL needs. */
function ReplConsole({
  output = "",
  placeholder = "REPL session will appear here.",
  label = "REPL session",
  continuation = false,
  onSend,
  onInterrupt,
  onSoftReset,
  onClear,
  disabled = false,
  className,
  ...props
}: ReplConsoleProps) {
  return (
    <div data-slot="repl-console" className={cn("flex flex-1 flex-col overflow-hidden", className)} {...props}>
      <Toolbar label="REPL controls" size="sm">
        <Button size="sm" variant="outline" onClick={onClear} disabled={disabled}>
          <Trash2 aria-hidden="true" />
          Clear
        </Button>
        <Button size="sm" variant="outline" onClick={onInterrupt} disabled={disabled}>
          <Square aria-hidden="true" />
          Interrupt
        </Button>
        <Button size="sm" variant="outline" onClick={onSoftReset} disabled={disabled}>
          <RotateCcw aria-hidden="true" />
          Soft reset
        </Button>
      </Toolbar>

      <div className="flex-1 overflow-hidden p-2">
        <Terminal
          output={output}
          placeholder={placeholder}
          label={label}
          followTail
          fill
          className="h-full"
        />
      </div>

      <CommandLine
        prompt={continuation ? "..." : ">>>"}
        label="REPL command"
        placeholder="Type a command and press Enter"
        disabled={disabled}
        onSend={(line) => line.trim() && onSend?.(line.trim())}
      />
    </div>
  )
}

export { ReplConsole }
export type { ReplConsoleProps }
