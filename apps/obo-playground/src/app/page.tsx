"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
import { DeviceFileManager } from "@nexus-tools/design-system/components/device-file-manager";
import { ESP32OutputPanel } from "@nexus-tools/design-system/components/esp32-output-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Checkbox } from "@nexus-tools/design-system/components/ui/checkbox";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import { Label } from "@nexus-tools/design-system/components/ui/label";
import { TabbedPanel } from "@nexus-tools/design-system/components/ui/tabbed-panel";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { copyCode, exportCode } from "@nexus-tools/design-system/lib/code-files";
import { Code, Puzzle, Save, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { PYTHON_EXAMPLE } from "@/blocks/examples";
import { compileWorld } from "@/builder/compile";
import { builder } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { TrackBuilderTab } from "@/components/builder/track-builder-tab";
import { Dashboard } from "@/components/dashboard";
import { InstallSdkButton } from "@/components/install-sdk-button";
import { PanelLayout, PanelToggles, usePanelLayout } from "@/components/panel-layout";
import { ScreenSizeNotice } from "@/components/screen-size-notice";
import { useSnowfall } from "@/components/snowfall";
import { WorldPanel } from "@/components/world-panel";
import { SCENE_COLORS, type CameraView } from "@/scene/world-scene";
import { SimulationClient } from "@/sim/simulation-client";
import { TRACK_PRESETS, trackFromPreset, type Track } from "@/sim/track";

import type { WorldSource } from "@/components/builder/world-source-switch";
import type { Example } from "@/components/world-menu";

const BlocksEditor = dynamic(() => import("@/components/blocks-editor").then((m) => m.BlocksEditor), {
  ssr: false,
  loading: () => <div className="text-muted-foreground flex h-full items-center justify-center">Loading blocks…</div>,
});

declare global {
  interface Window {
    __oboPlayground?: SimulationClient;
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
  const [pyOutput, setPyOutput] = useState("");
  const [simulation] = useState(
    () => new SimulationClient(
      trackFromPreset("oval"),
      ({ tone, message }) => toast[tone](message),
      (text) => setPyOutput((output) => output + text),
    ),
  );
  const [track, setTrack] = useState<Track>(simulation.track);
  const [trackKey, setTrackKey] = useState("oval");
  const [source, setSource] = useState<WorldSource>("preset");
  const [presetKey, setPresetKey] = useState("oval"); // the preset to go back to from My world
  const buildMode = useStore(builder, (s) => s.mode);
  const building = source === "custom" && buildMode === "build";
  const pieceColors = useMemo(() => ({ wall: colors.wall, tape: colors.tape }), [colors.wall, colors.tape]);
  const [view, setView] = useState<{ name: CameraView; nonce: number }>({ name: "chase", nonce: 0 });
  const getCodeRef = useRef<(() => string) | null>(null);
  const loadBlocksRef = useRef<((xml: string) => void) | null>(null);
  const [editor, setEditor] = useState<"blocks" | "python">("blocks");
  const [ranProgram, setRanProgram] = useState(editor); // the program started last, whichever tab is open now
  const [pyCode, setPyCode] = useState(loadPython);
  const [confirmClear, setConfirmClear] = useState(false);
  const getPythonRef = useRef<(() => string) | null>(null);
  const [askExample, setAskExample] = useState<Example | null>(null);
  const [pendingExample, setPendingExample] = useState<{ example: Example; editor: typeof editor } | null>(null);
  const [loadWithoutAsking, setLoadWithoutAsking] = useState(false);
  const [rememberTicked, setRememberTicked] = useState(false); // the box in the open dialog
  const panels = usePanelLayout(); // which of the code, bottom and sensors panels are shown
  const device = useDevice({
    noun: "car",
    initialFileName: "main.py",
    onShowOutput: () => {
      if (!panels.shown.bottom) panels.toggle("bottom");
    },
    onShowEditor: () => setEditor("python"),
  });
  const { editorRef } = device;
  const snowfall = useSnowfall(); // the snow, and its on/off button for the header

  const onPyChange = useCallback((code: string) => {
    setPyCode(code);
    try {
      localStorage.setItem(PYTHON_KEY, code);
    } catch {
      // not saved this time; nothing else depends on it
    }
  }, []);

  // Puts an example's program into one editor. Python is converted from the example's blocks.
  const loadIntoEditor = useCallback(
    async (example: Example, target: typeof editor) => {
      if (target === "python") {
        const { xmlToPython } = await import("@/blocks/robot-python");
        editorRef.current?.setActiveTabCode(xmlToPython(example.xml));
      } else {
        loadBlocksRef.current?.(example.xml);
      }
    },
    [editorRef],
  );

  useEffect(() => {
    if (!pendingExample || pendingExample.editor !== editor) return;
    const { example } = pendingExample;
    const frame = requestAnimationFrame(() => {
      setPendingExample(null);
      loadIntoEditor(example, editor).catch(() => toast.error("Couldn't load that example. Try again."));
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, pendingExample, loadIntoEditor]);

  useEffect(() => {
    simulation.connect();
    window.__oboPlayground = simulation;
    return () => {
      simulation.dispose();
      if (window.__oboPlayground === simulation) delete window.__oboPlayground;
    };
  }, [simulation]);

  // Python takes a few seconds to load the first time: start as soon as the Python tab is open.
  useEffect(() => {
    if (editor === "python") simulation.preloadPython();
  }, [editor, simulation]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (building || isTyping(e.target)) return;
      if (e.key.startsWith("Arrow")) {
        simulation.setKey(e.key, true);
        if (simulation.getSnapshot().mode === "manual") e.preventDefault();
      } else if (e.key === "1" || e.key === "2") {
        setView((v) => ({ name: e.key === "1" ? "chase" : "top", nonce: v.nonce + 1 }));
      }
    };
    const up = (e: KeyboardEvent) => simulation.setKey(e.key, false);
    const blur = () => simulation.clearKeys();
    if (building) simulation.clearKeys();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [simulation, building]);

  const applyTrack = useCallback(
    (next: Track, key: string) => {
      setTrack(next);
      setTrackKey(key);
      if (key in TRACK_PRESETS) {
        setPresetKey(key);
        setSource("preset");
      }
      simulation.setTrack(next);
    },
    [simulation],
  );

  // My world: build it from pieces, then Play turns it into a world the car can drive.
  const playWorld = useCallback(() => {
    const { items, name } = builder.getState();
    const check = checkWorld(items);
    if (!check.ok) {
      toast.info(check.problem ?? "Your world isn't ready yet.");
      return;
    }
    const world = compileWorld(name, items);
    setTrack(world);
    setTrackKey("my-world");
    simulation.setTrack(world);
    builder.getState().setMode("play");
    setView((v) => ({ name: "chase", nonce: v.nonce + 1 }));
  }, [simulation]);

  const buildWorld = useCallback(() => {
    simulation.stop();
    builder.getState().setMode("build");
  }, [simulation]);

  const changeSource = useCallback(
    (next: WorldSource) => {
      if (next === source) return;
      setSource(next);
      if (next === "custom") buildWorld();
      else applyTrack(trackFromPreset(presetKey), presetKey);
    },
    [source, buildWorld, applyTrack, presetKey],
  );

  const onRun = useCallback(() => {
    const { mode, running } = simulation.getSnapshot();
    if (mode !== "program") {
      toast.info(`Switch to Program mode to run your ${editor === "python" ? "code" : "blocks"}.`);
      return;
    }
    if (running) return simulation.stop();
    try {
      const code = editor === "python" ? pyCode : getCodeRef.current?.() ?? "";
      setRanProgram(editor);
      device.runner.hide();
      if (editor === "python" && code.trim()) setPyOutput("");
      simulation.run(editor, code);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't run that program.");
    }
  }, [simulation, editor, pyCode, device]);

  const carProgram = useCallback(
    () => (editor === "python" ? pyCode : (getPythonRef.current?.() ?? "")),
    [editor, pyCode],
  );

  const deviceActions = (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void device.run(carProgram())}
        disabled={!device.isConnected}
        title={device.isConnected ? "Run your blocks on the car (output in the Output tab)" : "Connect device first"}
      >
        <Zap aria-hidden="true" />
        Run in ESP32
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void device.save("main.py", carProgram())}
        disabled={!device.isConnected}
        title={device.isConnected ? "Save your blocks to the car as main.py" : "Connect device first"}
      >
        <Save aria-hidden="true" />
        Save Device
      </Button>
    </>
  );

  const loadExample = async (example: Example) => {
    try {
      await loadIntoEditor(example, editor);
    } catch {
      toast.error("Couldn't load that example. Try again.");
      return;
    }
    setPendingExample({ example, editor: editor === "python" ? "blocks" : "python" });
    applyTrack(trackFromPreset(example.track), example.track);
    toast.success(`Loaded “${example.title}” on ${TRACK_PRESETS[example.track].name}. Press Run!`);
  };

  // Asks before replacing the code, unless the user ticked "Remember my choice".
  const askToLoad = (example: Example) => {
    if (loadWithoutAsking) void loadExample(example);
    else setAskExample(example);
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
    <PanelLayout
      layout={panels}
      header={
        <WorkspaceNavbar
          title="Obo Playground"
          logoSrc="/brand/obo-playground-wordmark.webp"
          logoSrcDark="/brand/obo-playground-wordmark-dark.webp"
          actions={
            <>
              {snowfall.button}
              <PanelToggles layout={panels} />
            </>
          }
          connectionState={device.connectionState}
        />
      }
      left={
        <>
          {/* Both stay mounted so switching keeps the Blockly workspace and the editor's undo history. */}
          <div className={editor === "blocks" ? "h-full" : "hidden"}>
            <BlocksEditor
              getCodeRef={getCodeRef}
              getPythonRef={getPythonRef}
              loadBlocksRef={loadBlocksRef}
              world={{ key: trackKey, track }}
              onImportWorld={(key, t) => applyTrack(t, key)}
              title={modeSwitch}
              groupActions
              actions={deviceActions}
            />
          </div>
          <CodeEditor
            {...device.editorProps}
            className={editor === "python" ? "h-full" : "hidden"}
            title={modeSwitch}
            groupActions
            defaultFileName="main.py"
            code={pyCode}
            onChange={onPyChange}
            onCopy={() => void copyCode(pyCode)}
            // main.py is the file the car runs when it powers on.
            onExport={() => exportCode(pyCode, "main.py", "Saved main.py. Copy it to the car next to obocar.py.")}
            onClear={() => setConfirmClear(true)}
            onRunInESP32={() => void device.run(carProgram())}
          />
        </>
      }
      center={
        <WorldPanel
          simulation={simulation}
          track={track}
          building={building}
          view={view}
          colors={colors}
          onRun={onRun}
          editor={editor}
          ranProgram={ranProgram}
          onViewChange={(name) => setView((v) => ({ name, nonce: v.nonce + 1 }))}
        />
      }
      bottom={
        <ESP32OutputPanel
          {...device.outputProps({
            output: pyOutput,
            onStop: () => simulation.getSnapshot().running && simulation.stop(),
            onClear: () => setPyOutput(""),
          })}
          className="h-full"
        />
      }
      right={
        <TabbedPanel
          className="min-h-0"
          defaultValue="sensors"
          keepMounted
          keepTabsTogether
          tabs={[
            {
              id: "sensors",
              label: "Sensors",
              content: (
                <div className="scrollbar-thin min-h-0 overflow-y-auto p-2">
                  <Dashboard simulation={simulation} track={track} />
                </div>
              ),
            },
            {
              id: "files",
              label: "Device files",
              content: (
                <>
                  <DeviceFileManager
                    {...device.filesProps}
                    collapsible={false}
                    className="scrollbar-thin min-h-0 w-full flex-1 overflow-y-auto border-0 bg-transparent shadow-none"
                  />
                  <InstallSdkButton device={device} />
                </>
              ),
            },
          ]}
        />
      }
      rightBottom={
        <TabbedPanel
          className="h-full"
          defaultValue="builder"
          tabs={[
            {
              id: "builder",
              label: "Track builder",
              content: (
                <TrackBuilderTab
                  source={source}
                  trackKey={trackKey}
                  onPickWorld={askToLoad}
                  building={building}
                  colors={pieceColors}
                  onSourceChange={changeSource}
                  onPlay={playWorld}
                  onBuild={buildWorld}
                />
              ),
            },
          ]}
        />
      }
    >
      {/* Routes Blockly's prompt/confirm through design-system dialogs; rendered outside the panel group. */}
      <BlocklyDialogs />
      {snowfall.snow}
      {/* Phones and upright tablets: the playground needs a wide screen. */}
      <ScreenSizeNotice />
      <ConfirmDialog
        open={askExample !== null}
        onOpenChange={(open) => {
          if (open) return;
          setAskExample(null);
          setRememberTicked(false); // Cancel ignores the tick
        }}
        title={askExample ? `Load the “${askExample.title}” example?` : ""}
        confirmLabel="Load example"
        footerStart={
          <Label htmlFor="remember-example-choice" className="font-normal whitespace-nowrap">
            <Checkbox
              id="remember-example-choice"
              checked={rememberTicked}
              onCheckedChange={(checked) => setRememberTicked(checked === true)}
            />
            Remember my choice
          </Label>
        }
        onConfirm={() => {
          const example = askExample;
          if (rememberTicked) setLoadWithoutAsking(true);
          setRememberTicked(false);
          setAskExample(null);
          if (example) void loadExample(example);
        }}
      />
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear the code?"
        description="This keeps the two lines every program needs to talk to the car, and removes the rest."
        confirmLabel="Clear"
        tone="danger"
        onConfirm={() => {
          editorRef.current?.setActiveTabCode(PYTHON_START);
          setConfirmClear(false);
        }}
      />
    </PanelLayout>
  );
}
