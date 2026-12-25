"use client";

import { useESP32FileManager, type FileInfo, type SerialPort } from "@nexus-tools/esp32-uploader";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { toast } from "sonner";

import { DeviceSidebar } from "@nexus-tools/design-system/components/ui/device-sidebar";

interface DeviceFileManagerProps {
  serialPort: SerialPort | null;
  isConnected: boolean;
  /** Highlighted in the list. */
  activeFileName?: string | null;
  onError?: (error: string) => void;
  onOpenFileInEditor?: (filename: string, content: string) => void;
  /** Asked before a file is read: return true if it is already open and has been brought to the front, and the device isn't read again. */
  onFocusOpenFile?: (filename: string) => boolean;
  onExpandChange?: (expanded: boolean) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  /** See `DeviceSidebar`. */
  collapsible?: boolean;
  className?: string;
}

export interface DeviceFileManagerHandle {
  refreshFiles: () => void;
  /** Reads the list again and returns it; null if the device could not be read (`onError` is told). */
  listFiles: () => Promise<FileInfo[] | null>;
}

// Joins the headless `useESP32FileManager` hook to `DeviceSidebar`; it stays out of the esp32-uploader package, which has no design-system dependency.
/** `DeviceSidebar` has no concept of directories — only files render. */
export const DeviceFileManager = forwardRef<DeviceFileManagerHandle, DeviceFileManagerProps>(
  function DeviceFileManager(
    { serialPort, isConnected, activeFileName = null, onError, onOpenFileInEditor, onFocusOpenFile, onExpandChange, onConnect, onDisconnect, collapsible, className },
    ref
  ) {
    const { files, isLoading, error, fetchFiles, refreshFiles, downloadFile, viewFile, deleteFile } =
      useESP32FileManager({ serialPort });

    useImperativeHandle(ref, () => ({ refreshFiles, listFiles: () => fetchFiles("/") }), [refreshFiles, fetchFiles]);

    useEffect(() => {
      if (isConnected && serialPort) fetchFiles("/");
    }, [isConnected, serialPort, fetchFiles]);

    useEffect(() => {
      if (error) onError?.(error);
    }, [error, onError]);

    // The file being read from the device. A big file takes seconds over serial, so the read is
    // announced, and more presses are turned away: each would wait in line and open the file again later.
    const opening = useRef<string | null>(null);

    const handleFileSelect = async (filename: string) => {
      if (opening.current) {
        toast.info(`${opening.current} is still opening`);
        return;
      }
      if (onFocusOpenFile?.(filename)) {
        toast.info(`${filename} is already open`);
        return;
      }
      opening.current = filename;
      const notice = toast.loading(`Opening ${filename} from the device…`);
      try {
        const content = await viewFile(filename);
        onOpenFileInEditor?.(filename, content);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      } finally {
        opening.current = null;
        toast.dismiss(notice);
      }
    };

    const handleFileDownload = async (filename: string) => {
      try {
        await downloadFile(filename);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    };

    const handleFileDelete = async (filename: string) => {
      try {
        await deleteFile(filename);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    };

    return (
      <DeviceSidebar
        collapsible={collapsible}
        className={className}
        connectionState={isConnected ? "connected" : "disconnected"}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        onExpandChange={onExpandChange}
        busy={isLoading}
        onRefresh={() => refreshFiles()}
        files={files
          .filter((file) => !file.isDirectory)
          .map((file) => ({
            name: file.name,
            size: file.size,
            active: !!activeFileName && file.name.replace(/^\/+/, "") === activeFileName.replace(/^\/+/, ""),
          }))}
        onFileSelect={handleFileSelect}
        onFileDownload={handleFileDownload}
        onFileDelete={handleFileDelete}
      />
    );
  }
);
