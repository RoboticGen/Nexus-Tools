import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@nexus-tools/design-system/components/ui/alert-dialog"
import { Button, buttonVariants } from "@nexus-tools/design-system/components/ui/button"
import { Spinner } from "@nexus-tools/design-system/components/ui/spinner"
import { cn } from "@nexus-tools/design-system/lib/utils"

type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** `danger` styles the confirm button as destructive. */
  tone?: "danger" | "default"
  /** Awaited, so the button can show progress until it settles. */
  onConfirm: () => void | Promise<void>
  pending?: boolean
  footerStart?: React.ReactNode
  /** A second way to go on, between Cancel and Confirm. */
  otherAction?: { label: string; onClick: () => void }
}

/** Blocking confirmation for an action that cannot be undone. */
function ConfirmDialog({
  open,
  onOpenChange,
  title = "Are you sure?",
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
  pending = false,
  footerStart,
  otherAction,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-slot="confirm-dialog" className="grid-cols-1">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className={footerStart ? "sm:flex-wrap" : undefined}>
          {footerStart && (
            <div className="order-last flex items-center sm:order-none sm:basis-full">{footerStart}</div>
          )}
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          {otherAction && (
            <Button variant="outline" disabled={pending} onClick={otherAction.onClick}>
              {otherAction.label}
            </Button>
          )}
          <AlertDialogAction
            disabled={pending}
            // Not onOpenChange(false): the caller closes once the work settles, so the dialog cannot vanish while the action is still in flight.
            onClick={(event) => {
              event.preventDefault()
              void onConfirm()
            }}
            className={cn(
              buttonVariants({ variant: tone === "danger" ? "destructive" : "default" })
            )}
          >
            {pending && <Spinner />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export { ConfirmDialog }
