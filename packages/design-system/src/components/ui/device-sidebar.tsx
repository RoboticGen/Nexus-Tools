import {
  Download,
  FileText,
  FolderOpen,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { useState } from "react"

import { Button } from "@nexus-tools/design-system/components/ui/button"
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog"
import { ConnectionStatus, type ConnectionState } from "@nexus-tools/design-system/components/ui/connection-status"
import { cn } from "@nexus-tools/design-system/lib/utils"

type DeviceFile = {
  name: string
  size?: number
  active?: boolean
}

type DeviceSidebarProps = React.ComponentProps<"aside"> & {
  /** Connection state. */
  connectionState?: ConnectionState
  /** Connect callback. */
  onConnect?: () => void
  /** Disconnect callback. */
  onDisconnect?: () => void
  /** Files on the device. */
  files?: DeviceFile[]
  /** Called when a file is selected — opens it into the editor. */
  onFileSelect?: (filename: string) => void
  /** Renders a per-file download button. Omit to hide it. */
  onFileDownload?: (filename: string) => void
  /** Renders a per-file delete button, gated behind a confirm dialog. Omit to hide it. */
  onFileDelete?: (filename: string) => void
  /** Renders a "Refresh" button that re-lists the device's files. Omit to hide it. */
  onRefresh?: () => void
  /** Blocks interactions during flash. */
  busy?: boolean
}

/** Bytes, in the smallest unit that keeps the number under four digits. */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The board's connection and files. A tab names it. */
function DeviceSidebar({
  connectionState = "disconnected",
  onConnect,
  onDisconnect,
  files = [],
  onFileSelect,
  onFileDownload,
  onFileDelete,
  onRefresh,
  busy = false,
  className,
  ...props
}: DeviceSidebarProps) {
  const [deleting, setDeleting] = useState<string | null>(null)

  const isConnected = connectionState === "connected"

  return (
    <aside
      data-slot="device-sidebar"
      className={cn("flex flex-col overflow-hidden", className)}
      {...props}
    >
      <div className="border-border border-b p-3">
        <ConnectionStatus
          state={connectionState}
          onConnect={onConnect}
          onDisconnect={onDisconnect}
          disabled={busy}
        />
      </div>

      {isConnected && (
        <div className="flex-1 overflow-auto p-2">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-muted-foreground text-[0.625rem] font-medium tracking-wide uppercase">
              Files
            </span>
            {onRefresh && (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={onRefresh}
                disabled={busy}
                aria-label="Refresh device files"
              >
                <RefreshCw aria-hidden="true" />
              </Button>
            )}
          </div>

          {files.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <FolderOpen className="text-muted-foreground size-8" aria-hidden="true" />
              <p className="text-muted-foreground text-xs">No files on device</p>
            </div>
          ) : (
            <ul aria-label="Device files" className="space-y-0.5">
              {files.map((file) => (
                <li key={file.name} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-current={file.active ? "true" : undefined}
                    disabled={busy}
                    onClick={() => onFileSelect?.(file.name)}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                      "hover:bg-accent hover:text-accent-foreground",
                      "focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:outline-none",
                      "disabled:pointer-events-none disabled:opacity-50",
                      file.active && "bg-accent text-accent-foreground font-medium"
                    )}
                  >
                    <FileText
                      className="text-muted-foreground size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate">{file.name}</span>
                    {file.size !== undefined && (
                      <span className="text-muted-foreground shrink-0 text-[0.625rem] tabular-nums">
                        {formatSize(file.size)}
                      </span>
                    )}
                  </button>
                  {onFileDownload && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={busy}
                      onClick={() => onFileDownload(file.name)}
                      aria-label={`Download ${file.name}`}
                    >
                      <Download aria-hidden="true" />
                    </Button>
                  )}
                  {onFileDelete && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={busy}
                      onClick={() => setDeleting(file.name)}
                      aria-label={`Delete ${file.name}`}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? `Delete ${deleting}?` : "Delete file?"}
        description="This removes the file from the device's flash memory. This cannot be undone."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          if (deleting) onFileDelete?.(deleting)
          setDeleting(null)
        }}
      />
    </aside>
  )
}

export { DeviceSidebar }
export type { DeviceSidebarProps, DeviceFile }
