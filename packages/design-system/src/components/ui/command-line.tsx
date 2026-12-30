import { CornerDownLeft } from "lucide-react"
import { useState } from "react"

import { Button } from "@nexus-tools/design-system/components/ui/button"
import { cn } from "@nexus-tools/design-system/lib/utils"

type CommandLineProps = {
  /** The sign before what is typed. */
  prompt: string
  /** Names the field for assistive tech. */
  label: string
  placeholder: string
  /** Called with the line on Enter or Send, just as it was typed, so it may be empty. The field clears itself. */
  onSend: (line: string) => void
  disabled?: boolean
  /** The field. */
  ref?: React.Ref<HTMLInputElement>
}

/** One line to type for a running Python, with the earlier ones on the up and down keys. Used by `ReplConsole`. */
function CommandLine({ prompt, label, placeholder, onSend, disabled = false, ref }: CommandLineProps) {
  const [value, setValue] = useState("")
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)

  const send = () => {
    onSend(value)
    if (value.trim()) setHistory((current) => [...current, value])
    setHistoryIndex(null)
    setValue("")
  }

  const recall = (direction: -1 | 1) => {
    if (history.length === 0) return

    const next =
      historyIndex === null
        ? history.length - 1
        : Math.min(Math.max(historyIndex + direction, 0), history.length - 1)

    // Walking past the oldest entry with ↑ stays put; past the newest with ↓ clears the line, matching a shell history buffer.
    if (direction === 1 && historyIndex === history.length - 1) {
      setHistoryIndex(null)
      setValue("")
      return
    }

    setHistoryIndex(next)
    setValue(history[next])
  }

  return (
    <form
      className="border-border flex items-center gap-2 border-t px-2 py-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      {/* Decorative: the input's own aria-label is the accessible name.
          A sighted-only glyph, same reasoning as the terminal prompt in a
          real serial console. */}
      <span aria-hidden="true" className="text-muted-foreground shrink-0 font-mono text-xs">
        {prompt}
      </span>
      <input
        ref={ref}
        type="text"
        value={value}
        disabled={disabled}
        aria-label={label}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault()
            recall(-1)
          } else if (event.key === "ArrowDown") {
            event.preventDefault()
            recall(1)
          }
        }}
        className={cn(
          "h-7 flex-1 rounded-md border border-transparent bg-transparent px-1.5 font-mono text-xs",
          "outline-none transition-colors",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3",
          "disabled:pointer-events-none disabled:opacity-50"
        )}
      />
      <Button type="submit" size="icon-sm" variant="ghost" disabled={disabled} aria-label="Send">
        <CornerDownLeft aria-hidden="true" />
      </Button>
    </form>
  )
}

export { CommandLine }
