"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeEditor, type CodeEditorHandle} from "@nexus-tools/design-system/components/code-editor";
import { DeviceFileManager, type DeviceFileManagerHandle } from "@nexus-tools/design-system/components/device-file-manager";
import { ESP32OutputPanel, type ESP32OutputPanelHandle } from "@nexus-tools/design-system/components/esp32-output-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@nexus-tools/design-system/components/ui/resizable";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { WorkspaceColumn, WorkspaceLayout } from "@nexus-tools/design-system/components/ui/workspace-layout";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { serialStreamManager, useESP32Runner, type SerialPort } from "@nexus-tools/esp32-uploader";
import { getSkulpt, loadSkulptLibrary } from "@nexus-tools/skulpt-executor";
import { Code, Puzzle, Save, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { PYTHON_EXAMPLE } from "@/blocks/examples";
import { Dashboard } from "@/components/dashboard";
import { ExamplesMenu, type Example } from "@/components/examples-menu";
import { WorldPanel } from "@/components/world-panel";
import { SCENE_COLORS, type CameraView } from "@/scene/world-scene";
import { PlaygroundSim } from "@/sim/playground-sim";
import { pythonProgram } from "@/sim/python-program";
import { TRACK_PRESETS, trackFromPreset, type Track } from "@/sim/track";

const BlocksEditor = dynamic(() => import("@/components/blocks-editor").then((m) => m.BlocksEditor), {
  ssr: false,
  loading: () => <div className="text-muted-foreground flex h-full items-center justify-center">Loading blocks…</div>,
});

declare global {
  interface Window {
    __oboPlayground?: PlaygroundSim;
  }
}

const PYTHON_START = "from obocar import OBOCar\nimport time\n\ncar = OBOCar()\n";
const PYTHON_KEY = "obo-playground.python";

// Storage can throw (blocked site data, sandboxed iframes); the editor must still work.
function loadPython() {
  try {
    return localStorage.getItem(PYTHON_KEY) ?? PYTHON_EXAMPLE;
  } catch {
    return PYTHON_EXAMPLE;
  }
}

// Keys typed into a field or the block editor must not drive the car or switch the camera.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
    !!target.closest(".injectionDiv, .blocklyWidgetDiv"));

export default function Home() {
  const { resolvedTheme } = useTheme();
  const colors = SCENE_COLORS[resolvedTheme];
  const [sim] = useState(
    () => new PlaygroundSim(trackFromPreset("oval"), ({ tone, message }) => toast[tone](message)),
  );
  const [track, setTrack] = useState<Track>(sim.track);
  const [trackKey, setTrackKey] = useState("oval");
  const [view, setView] = useState<{ name: CameraView; nonce: number }>({ name: "chase", nonce: 0 });
  const getCodeRef = useRef<(() => string) | null>(null);
  const loadBlocksRef = useRef<((xml: string) => void) | null>(null);
  const snap = useSyncExternalStore(sim.subscribe, sim.getSnapshot, sim.getSnapshot);
  const [editor, setEditor] = useState<"blocks" | "python">("blocks");
  const [ranProgram, setRanProgram] = useState(editor); // the program started last, whichever tab is open now
  const [pyCode, setPyCode] = useState(loadPython);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pyOutput, setPyOutput] = useState("");
  const [isDeviceConnected, setIsDeviceConnected] = useState(false);
  const [serialPort, setSerialPort] = useState<SerialPort | null>(null);
  const outputPanelRef = useRef<ESP32OutputPanelHandle>(null);
  const fileManagerRef = useRef<DeviceFileManagerHandle>(null);
  const saveFileToDeviceRef = useRef<((filename: string, content: string) => Promise<void>) | undefined>(undefined);
  const getPythonRef = useRef<(() => string) | null>(null);
  const device = useESP32Runner();
  const codeEditorRef = useRef<CodeEditorHandle>(null);
  const [activeFileName, setActiveFileName] = useState("main.py");

  const onPyChange = useCallback((code: string) => {
    setPyCode(code);
    try {
      localStorage.setItem(PYTHON_KEY, code);
    } catch {
      // not saved this time; nothing else depends on it
    }
  }, []);

  // The wasm engine loads on the client only; dispose() lets a remount build a fresh world.
  useEffect(() => {
    void sim.setTrack(sim.track);
    window.__oboPlayground = sim; // for debugging and advanced lessons
    return () => sim.dispose();
  }, [sim]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key.startsWith("Arrow")) {
        sim.keys.add(e.key);
        if (sim.mode === "manual") e.preventDefault();
      } else if (e.key === "1" || e.key === "2") {
        setView((v) => ({ name: e.key === "1" ? "chase" : "top", nonce: v.nonce + 1 }));
      }
    };
    const up = (e: KeyboardEvent) => sim.keys.delete(e.key);
    const blur = () => sim.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [sim]);

  const applyTrack = useCallback(
    (next: Track, key: string) => {
      setTrack(next);
      setTrackKey(key);
      void sim.setTrack(next);
    },
    [sim],
  );

  const runPython = useCallback(async () => {
    if (!pyCode.trim()) {
      toast.info("Write some code first!");
      return;
    }
    try {
      await loadSkulptLibrary();
    } catch {
      toast.error("Python couldn't load. Check your connection and try again.");
      return;
    }
    setPyOutput("");
    device.hide();
    sim.run(() => pythonProgram(getSkulpt(), pyCode, (text) => setPyOutput((out) => out + text)));
  }, [sim, pyCode, device]);

  const onRun = useCallback(() => {
    if (sim.mode !== "program") {
      toast.info(`Switch to Program mode to run your ${editor === "python" ? "code" : "blocks"}.`);
      return;
    }
    if (sim.running) return sim.stop();
    setRanProgram(editor);
    device.hide();
    if (editor === "python") void runPython();
    else sim.run(getCodeRef.current?.() ?? "");
  }, [sim, editor, runPython, device]);

    const carProgram = useCallback(
    () => (editor === "python" ? pyCode : (getPythonRef.current?.() ?? "")),
    [editor, pyCode],
  );

  const runOnDevice = useCallback(async () => {
    if (!serialPort) {
      toast.info("Connect the car first");
      return;
    }
    const code = carProgram();
    if (!code.trim()) {
      toast.info("Write some code first!");
      return;
    }
    try {
      await serialStreamManager.initialize(serialPort);
    } catch (error) {
      toast.error(`Failed to run on the car: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    outputPanelRef.current?.showOutput();
    const outcome = await device.run(code);
    if (outcome === "error") toast.error("Your code stopped with an error - see Output");
  }, [serialPort, carProgram, device]);

  const saveToDevice = useCallback(async (filename: string, content: string) => {
    if (!saveFileToDeviceRef.current) {
      toast.info("Connect the car first");
      return;
    }
    try {
      await saveFileToDeviceRef.current(filename, content);
      toast.success(
        filename === "main.py" ? "Saved main.py to the car. It runs whenever the car powers on." : `Saved ${filename} to the car`,
      );
      fileManagerRef.current?.refreshFiles();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save file");
    }
  }, []);

  const onOutputStop = useCallback(() => {
    if (device.showing && device.isRunning) device.stop();
    else if (sim.running) sim.stop();
  }, [device, sim]);

  const onOutputClear = useCallback(() => {
    if (device.showing) device.clear();
    else setPyOutput("");
  }, [device]);

  const deviceActions = (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void runOnDevice()}
        disabled={!serialPort}
        title={serialPort ? "Run your blocks on the car (output in the Output tab)" : "Connect device first"}
      >
        <Zap aria-hidden="true" />
        Run in ESP32
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void saveToDevice("main.py", carProgram())}
        disabled={!serialPort}
        title={serialPort ? "Save your blocks to the car as main.py" : "Connect device first"}
      >
        <Save aria-hidden="true" />
        Save Device
      </Button>
    </>
  );

  const onCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pyCode);
      toast.success("Code copied to clipboard");
    } catch {
      toast.error("Couldn't copy. Select the code and copy it by hand.");
    }
  };

  // main.py is the file the car runs when it powers on.
  const onExportPython = () => {
    const url = URL.createObjectURL(new Blob([pyCode], { type: "text/x-python" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "main.py";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Saved main.py. Copy it to the car next to obocar.py.");
  };

  // An example sets up its world and the program, in whichever editor is open: Python is
  // converted from the example's blocks.
  const onPickExample = async (example: Example) => {
    if (editor === "python") {
      try {
        const { xmlToPython } = await import("@/blocks/robot-python");
        codeEditorRef.current?.setActiveTabCode(xmlToPython(example.xml));
      } catch {
        toast.error("Couldn't load that example. Try again.");
        return;
      }
    } else {
      loadBlocksRef.current?.(example.xml);
    }
    applyTrack(trackFromPreset(example.track), example.track);
    toast.success(`Loaded “${example.title}” on ${TRACK_PRESETS[example.track].name}. Press Run!`);
  };

  const modeSwitch = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={editor}
      onValueChange={(v) => v && setEditor(v as typeof editor)}
      aria-label="Program with"
    >
      <ToggleGroupItem value="blocks" title="Program with blocks">
        <Puzzle aria-hidden="true" className="text-brand-teal" />
        Blocks
      </ToggleGroupItem>
      <ToggleGroupItem value="python" title="Program in Python, with the OBO car SDK">
        <Code aria-hidden="true" className="text-brand-sky" />
        Python
      </ToggleGroupItem>
    </ToggleGroup>
  );

  return (
    <WorkspaceLayout
      header={
        <WorkspaceNavbar
          title="Obo Playground"
          logoSrc="/brand/obo-playground-wordmark.webp"
          logoSrcDark="/brand/obo-playground-wordmark-dark.webp"
          actions={<ExamplesMenu onPick={onPickExample} />}
          connectionState={isDeviceConnected ? "connected" : "disconnected"}
        />
      }
      sidebar={
        <DeviceFileManager
          ref={fileManagerRef}
          serialPort={serialPort}
          isConnected={serialPort !== null}
          activeFileName={activeFileName}
          onError={(error) => toast.error(error)}
                    onOpenFileInEditor={(name, content) => {
            setEditor("python");
            codeEditorRef.current?.openFileInTab(name, content);
          }}
          onConnect={() => outputPanelRef.current?.connectToDevice()}
          onDisconnect={() => outputPanelRef.current?.resetConnection()}
        />
      }
    >
      <WorkspaceColumn grow={3} collapsible collapsedSize={0}>
        <ResizablePanelGroup direction="vertical" className="gap-2">
          <ResizablePanel defaultSize={68} minSize={20}>
            {/* Both stay mounted so switching keeps the Blockly workspace and the editor's undo history. */}
            <div className={editor === "blocks" ? "h-full" : "hidden"}>
              <BlocksEditor
                getCodeRef={getCodeRef}
                getPythonRef={getPythonRef}
                loadBlocksRef={loadBlocksRef}
                world={{ key: trackKey, track }}
                onImportWorld={(key, t) => applyTrack(t, key)}
                title={modeSwitch}
                actions={deviceActions}
              />
            </div>
            <CodeEditor
              ref={codeEditorRef}
              className={editor === "python" ? "h-full" : "hidden"}
              title={modeSwitch}
              defaultFileName="main.py"
              onActiveTabChange={setActiveFileName}
              code={pyCode}
              onChange={onPyChange}
              onCopy={onCopyPython}
              onExport={onExportPython}
              onClear={() => setConfirmClear(true)}
              onRunInESP32={() => void runOnDevice()}
              onSaveToDevice={(filename, content) => void saveToDevice(filename, content)}
              isConnected={serialPort !== null}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={32} minSize={15}>
            <ESP32OutputPanel
              ref={outputPanelRef}
              output={device.showing ? device.output : pyOutput}
              onClear={onOutputClear}
              onStop={onOutputStop}
              code={pyCode}
              onStatusUpdate={(status) => toast.info(status)}
              onError={(error) => toast.error(error)}
              onSaveFileToDevice={(saveFunc) => {
                saveFileToDeviceRef.current = saveFunc;
              }}
              onConnectionStatusChange={setIsDeviceConnected}
              onSerialPortChange={setSerialPort}
              className="h-full"
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </WorkspaceColumn>
      <WorkspaceColumn grow={4}>
        <WorldPanel
          sim={sim}
          snap={snap}
          track={track}
          trackKey={trackKey}
          view={view}
          colors={colors}
          onRun={onRun}
          program={(snap?.running ? ranProgram : editor) === "python" ? "Python" : "blocks"}
          onTrackChange={(key) => applyTrack(trackFromPreset(key), key)}
          onViewChange={(name) => setView((v) => ({ name, nonce: v.nonce + 1 }))}
        />
      </WorkspaceColumn>
      <WorkspaceColumn grow={2} collapsible collapsedSize={0}>
        <Dashboard snap={snap} track={track} colors={colors} onApplyTrack={(t) => {
          applyTrack(t, "custom");
          toast.success("Track updated!");
        }} />
      </WorkspaceColumn>

      {/* Routes Blockly's prompt/confirm through design-system dialogs; rendered outside the panel group. */}
      <BlocklyDialogs />
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear the code?"
        description="This keeps the two lines every program needs to talk to the car, and removes the rest."
        confirmLabel="Clear"
        tone="danger"
        onConfirm={() => {
          codeEditorRef.current?.setActiveTabCode(PYTHON_START);
          setConfirmClear(false);
        }}
      />
    </WorkspaceLayout>
  );
}
