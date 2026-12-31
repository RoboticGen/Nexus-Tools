"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
import { DeviceFileManager } from "@nexus-tools/design-system/components/device-file-manager";
import { ESP32OutputPanel } from "@nexus-tools/design-system/components/esp32-output-panel";
import { LibrariesPanel } from "@nexus-tools/design-system/components/libraries-panel";
import { ProjectFileButtons, ProjectsPanel, SaveAsProjectButton } from "@nexus-tools/design-system/components/projects-panel";
import { useSnowfall } from "@nexus-tools/design-system/components/snowfall";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Checkbox } from "@nexus-tools/design-system/components/ui/checkbox";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import { Label } from "@nexus-tools/design-system/components/ui/label";
import { TabbedPanel } from "@nexus-tools/design-system/components/ui/tabbed-panel";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import { useLibraries } from "@nexus-tools/design-system/hooks/use-libraries";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { withLibraries } from "@nexus-tools/design-system/lib/board-libraries";
import { copyCode } from "@nexus-tools/design-system/lib/code-files";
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
import { ModeSwitch } from "@/components/mode-switch";
import { PanelLayout, PanelToggles, usePanelLayout } from "@/components/panel-layout";
import { ScreenSizeNotice } from "@/components/screen-size-notice";
import { usePlaygroundProjects } from "@/components/use-playground-projects";
import { WorldPanel } from "@/components/world-panel";
import { SCENE_COLORS, type CameraView } from "@/scene/world-scene";
import { SimulationClient } from "@/sim/simulation-client";
import { TRACK_PRESETS, trackFromPreset, type Track } from "@/sim/track";

import type { BlocksHandle } from "@/components/blocks-editor";
import type { WorldSource } from "@/components/builder/track-builder-tab";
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
const FOLDERS = { python: "python", world: "worlds", library: "libraries" }; // in a project
const BUILT_IN = ["obocar"]; // the simulated car has it, and the real one gets it with InstallSdkButton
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
  const [remembered, setRemembered] = useState<"code" | "world" | null>(null); // what to load without asking: the example's code too, or only its world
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
  const libraries = useLibraries();
  const car = withLibraries(device, libraries.copyToBoard, libraries.canSave); // a program on the car finds only the libraries that are there too
  const { editorRef } = device;
  const snowfall = useSnowfall(); // the snow, and its on/off button for the header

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
      return false;
    }
    const world = compileWorld(name, items);
    setTrack(world);
    setTrackKey("my-world");
    simulation.setTrack(world);
    builder.getState().setMode("play");
    setView((v) => ({ name: "chase", nonce: v.nonce + 1 }));
    return true;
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

  const [blocks, setBlocks] = useState<BlocksHandle | null>(null);
  const { projects, worlds, pickWorld, addExample, saving, checkWorldName, askWorld } = usePlaygroundProjects({
    blocks,
    editorRef,
    libraries,
    blankPython: PYTHON_START,
    showEditor: setEditor,
    runWorld: () => {
      setSource("custom");
      if (!playWorld()) buildWorld();
    },
    buildWorld,
    leaveWorld: () => changeSource("preset"),
    preset: { key: source === "custom" ? "my-world" : trackKey, track },
    showPreset: ({ key, track }) => applyTrack(track, key),
  });

  // An open project is saved in the database; only other work is kept in this browser.
  useEffect(() => {
    try {
      if (projects.openId) localStorage.removeItem(PYTHON_KEY);
      else localStorage.setItem(PYTHON_KEY, pyCode);
    } catch {
      // not saved this time; nothing else depends on it
    }
  }, [projects.openId, pyCode]);

  const onRun = useCallback(() => {
    const { mode, running } = simulation.getSnapshot();
    if (mode !== "program") {
      toast.info(`Switch to Program mode to run your ${editor === "python" ? "code" : "blocks"}.`);
      return;
    }
    if (running) return simulation.stop();
    try {
      const code = editor === "python" ? pyCode : getCodeRef.current?.() ?? "";
      const imported = editor === "python" ? libraries.forBrowser(code) : {};
      if (!imported) return;
      setRanProgram(editor);
      device.runner.hide();
      if (editor === "python" && code.trim()) setPyOutput("");
      simulation.run(editor, code, imported);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't run that program.");
    }
  }, [simulation, editor, pyCode, device, libraries]);

  const carProgram = useCallback(
    () => (editor === "python" ? pyCode : (getPythonRef.current?.() ?? "")),
    [editor, pyCode],
  );

  const deviceActions = (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void car.run(carProgram())}
        disabled={!device.isConnected}
        title={device.isConnected ? "Run your blocks on the car (output in the Output tab)" : "Connect device first"}
      >
        <Zap aria-hidden="true" />
        Run in ESP32
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void device.saveProject([{ name: "main.py", content: carProgram() }])}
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
      if (projects.openId) addExample(example);
      else await loadIntoEditor(example, editor);
    } catch {
      toast.error("Couldn't load that example. Try again.");
      return;
    }
    if (!projects.openId) setPendingExample({ example, editor: editor === "python" ? "blocks" : "python" });
    applyTrack(trackFromPreset(example.track), example.track);
    toast.success(`Loaded “${example.title}” on ${TRACK_PRESETS[example.track].name}. Press Run!`);
  };

  const pickExample = (example: Example, load: "code" | "world") => {
    if (load === "code") void loadExample(example);
    else applyTrack(trackFromPreset(example.track), example.track);
  };

  // Asks whether to load the example's code or keep the student's, unless they ticked "Remember my choice".
  const askToLoad = (example: Example) => {
    if (remembered) pickExample(example, remembered);
    else setAskExample(example);
  };

  const answerExample = (load: "code" | "world") => {
    if (rememberTicked) setRemembered(load);
    setRememberTicked(false);
    setAskExample(null);
    if (askExample) pickExample(askExample, load);
  };

  const modeSwitch = (
    <ModeSwitch
      label="Program with"
      value={editor}
      onChange={setEditor}
      options={[
        { value: "blocks", label: "Blocks", title: "Program with blocks", icon: Puzzle, iconClass: "text-brand-teal" },
        { value: "python", label: "Python", title: "Program in Python, with the OBO car SDK", icon: Code, iconClass: "text-brand-sky" },
      ]}
    />
  );

  return (
    <PanelLayout
      layout={panels}
      header={
        <WorkspaceNavbar
          title="Obo Playground"
          logoSrc="/brand/obo-playground-wordmark.webp"
          actions={
            <>
              {snowfall.button}
              <PanelToggles layout={panels} />
            </>
          }
          connectionState={device.connectionState}
          onBeforeLogout={projects.save}
        />
      }
      left={
        <>
          {/* Both stay mounted so switching keeps the Blockly workspace and the editor's undo history. */}
          <div className={editor === "blocks" ? "h-full" : "hidden"}>
            <BlocksEditor
              visible={editor === "blocks"}
              projectOpen={projects.openId !== null}
              onHandle={setBlocks}
              onChange={projects.changed}
              getCodeRef={getCodeRef}
              getPythonRef={getPythonRef}
              loadBlocksRef={loadBlocksRef}
              title={modeSwitch}
              actions={
                <>
                  <SaveAsProjectButton projects={projects} />
                  <ProjectFileButtons projects={projects} />
                  {deviceActions}
                </>
              }
            />
          </div>
          <CodeEditor
            {...car.editorProps}
            className={editor === "python" ? "h-full" : "hidden"}
            title={modeSwitch}
            actions={
              <>
                <SaveAsProjectButton projects={projects} />
                <ProjectFileButtons projects={projects} />
              </>
            }
            keepClosedFiles={projects.inProject}
            onFilesChange={projects.changed}
            blankCode={PYTHON_START}
            defaultFileName="main.py"
            code={pyCode}
            onChange={setPyCode}
            onCopy={() => void copyCode(pyCode)}
            onClear={() => setConfirmClear(true)}
            onRunInESP32={() => void car.run(carProgram())}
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
          className="min-h-0 [&_[role=tab]]:px-1.5" // four tabs, and the world needs the room
          defaultValue="sensors"
          keepMounted
          keepTabsTogether
          tabs={[
            {
              id: "sensors",
              label: "Sensors",
              content: (
                <div className="scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto p-2 [container-type:size]">
                  <Dashboard simulation={simulation} track={track} />
                </div>
              ),
            },
            { id: "projects", label: "Projects", content: <ProjectsPanel projects={projects} folders={FOLDERS} /> },
            { id: "libraries", label: "Libraries", content: <LibrariesPanel libraries={libraries} projects={projects} builtIn={BUILT_IN} /> },
            {
              id: "files",
              label: "Device files",
              content: (
                <>
                  <DeviceFileManager
                    {...device.filesProps}
                    className="scrollbar-thin min-h-0 flex-1 overflow-y-auto"
                  />
                  <InstallSdkButton device={device} />
                </>
              ),
            },
          ]}
        />
      }
      rightBottom={
        <TrackBuilderTab
          source={source}
          trackKey={trackKey}
          onPickWorld={askToLoad}
          building={building}
          colors={pieceColors}
          onSourceChange={changeSource}
          onPlay={playWorld}
          onBuild={buildWorld}
          worlds={worlds}
          onPickSaved={pickWorld}
          saving={saving}
          onNameBlur={checkWorldName}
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
        description={projects.openId ? "Your code stays saved in its own files. The example opens in new ones." : undefined}
        confirmLabel="Load example"
        otherAction={{ label: "Keep my code", onClick: () => answerExample("world") }}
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
        onConfirm={() => answerExample("code")}
      />
      <ConfirmDialog
        open={askWorld.open}
        onOpenChange={(open) => !open && askWorld.onCancel()}
        title="Replace the world you're building?"
        description="It isn't saved."
        confirmLabel="Replace"
        onConfirm={askWorld.onConfirm}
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
