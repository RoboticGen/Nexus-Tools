import { Redo2, Undo2 } from "lucide-react"

import { Button } from "@nexus-tools/design-system/components/ui/button"

type UndoButtonsProps = {
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

/** Undo and redo, for a toolbar. `data-preview` names them for OBO Lab's hover cards. */
function UndoButtons({ onUndo, onRedo, canUndo, canRedo }: UndoButtonsProps) {
  return (
    <>
      <Button size="icon" variant="ghost" data-preview="undo" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}>
        <Undo2 aria-hidden="true" />
      </Button>
      <Button size="icon" variant="ghost" data-preview="redo" aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={onRedo}>
        <Redo2 aria-hidden="true" />
      </Button>
    </>
  )
}

export { UndoButtons }
