"use client";

import { serialStreamManager, useESP32Runner, type SerialPort } from "@nexus-tools/esp32-uploader";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { useSaveProject, type ProgramFile } from "@nexus-tools/design-system/hooks/use-save-project";

import type { CodeEditorHandle } from "@nexus-tools/design-system/components/code-editor";
import type { DeviceFileManagerHandle } from "@nexus-tools/design-system/components/device-file-manager";
import type { ESP32OutputPanelHandle } from "@nexus-tools/design-system/components/esp32-output-panel";
import type { OutputPanelProps } from "@nexus-tools/design-system/components/ui/output-panel";

interface UseDeviceOptions {
  /** What messages call the board. */
  noun?: string;
  /** Highlighted in the file list until a tab is opened. */
  initialFileName?: string;
  /** Called before the output panel is used, for an app that can hide it. */
  onShowOutput?: () => void;
  /** Called when a device file is shown in the code editor, for an app that can hide the editor. */
  onShowEditor?: () => void;
}

const showError = (message: string) => toast.error(message);
const showInfo = (message: string) => toast.info(message);

/**
 * The connected board, and what joins the three panels that use it. Spread `editorProps`,
 * `filesProps` and `outputProps(…)` on `CodeEditor`, `DeviceFileManager` and `ESP32OutputPanel`.
 */
export function useDevice({ noun = "device", initialFileName, onShowOutput, onShowEditor }: UseDeviceOptions = {}) {
  const runner = useESP32Runner();
  const [connected, setConnected] = useState(false);
  const [serialPort, setSerialPort] = useState<SerialPort | null>(null);
  const [activeFileName, setActiveFileName] = useState(initialFileName ?? null);
  const editorRef = useRef<CodeEditorHandle>(null);
  const filesRef = useRef<DeviceFileManagerHandle>(null);
  const outputRef = useRef<ESP32OutputPanelHandle>(null);
  const isConnected = serialPort !== null;

  /** Runs `code` on the board, with its output in the Output tab. */
  const run = async (code: string) => {
    if (!serialPort) {
      toast.info(`Connect the ${noun} first`);
      return;
    }
    if (!code.trim()) {
      toast.info("No code to run");
      return;
    }
    try {
      await serialStreamManager.initialize(serialPort);
    } catch (error) {
      toast.error(`Failed to run on the ${noun}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    onShowOutput?.();
    outputRef.current?.showOutput();
    const outcome = await runner.run(code);
    if (outcome === "error") toast.error("Your code stopped with an error - see Output");
  };

  /** Saves a file to the board's flash. */
  const save = useCallback(
    async (filename: string, content: string) => {
      if (!isConnected || !outputRef.current) {
        toast.info(`Connect the ${noun} first`);
        return;
      }
      try {
        await outputRef.current.saveFile(filename, content);
        // main.py is the file MicroPython runs at power-on.
        toast.success(`Saved ${filename} to the ${noun}${filename === "main.py" ? `. It runs whenever the ${noun} powers on.` : ""}`);
        filesRef.current?.refreshFiles();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to save file");
      }
    },
    [isConnected, noun]
  );

  const { saveProject, ...saveQuestion } = useSaveProject(noun, serialPort, () => filesRef.current?.refreshFiles());

  /** The files on the board now, or null if they couldn't be read (the user has been told). */
  const listFiles = useCallback(async () => (await filesRef.current?.listFiles()) ?? null, []);

  return {
    runner,
    isConnected,
    connectionState: connected ? ("connected" as const) : ("disconnected" as const),
    editorRef,
    run,
    save,
    saveProject,
    listFiles,
    showOutput: () => outputRef.current?.showOutput(),
    editorProps: {
      ref: editorRef,
      isConnected,
      onActiveTabChange: (name: string) => setActiveFileName(name),
      onSaveToDevice: (files: ProgramFile[]) => saveProject(files),
      onSaveDeviceFile: save,
    },
    filesProps: {
      ref: filesRef,
      serialPort,
      isConnected,
      activeFileName,
      ...saveQuestion,
      onError: showError,
      onOpenFileInEditor: (filename: string, content: string) => {
        onShowEditor?.();
        editorRef.current?.openFileInTab(filename, content);
      },
      onFocusOpenFile: (filename: string) => {
        const open = editorRef.current?.focusTab(filename) ?? false;
        if (open) onShowEditor?.();
        return open;
      },
      onConnect: () => {
        onShowOutput?.();
        outputRef.current?.connectToDevice();
      },
      onDisconnect: () => outputRef.current?.resetConnection(),
    },
    /** Takes the browser run's output and buttons; the panel shows the board's instead while that is the latest run. */
    outputProps: ({ output, onStop, onClear }: { output: OutputPanelProps["output"]; onStop: () => void; onClear: () => void }) => ({
      ref: outputRef,
      output: runner.showing ? runner.output : output,
      onStop: runner.showing && runner.isRunning ? () => void runner.stop() : onStop,
      onClear: runner.showing ? runner.clear : onClear,
      onStatusUpdate: showInfo,
      onError: showError,
      onConnectionStatusChange: setConnected,
      onSerialPortChange: setSerialPort,
    }),
  };
}
