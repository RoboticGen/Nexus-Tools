"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
import { Checkbox } from "@nexus-tools/design-system/components/ui/checkbox";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import { Label } from "@nexus-tools/design-system/components/ui/label";
import { Terminal } from "@nexus-tools/design-system/components/ui/terminal";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { Code, Puzzle } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { PYTHON_EXAMPLE } from "@/blocks/examples";
import { compileWorld } from "@/builder/compile";
import { builder } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { TrackBuilderCard } from "@/components/builder/track-builder-card";
import { Dashboard } from "@/components/dashboard";
import { EmptyBottomPanel, PanelLayout, PanelToggles, usePanelLayout } from "@/components/panel-layout";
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
  const [pyKey, setPyKey] = useState(0); // bumped to reload the editor with an example
  const [confirmClear, setConfirmClear] = useState(false);
  const [askExample, setAskExample] = useState<Example | null>(null);
  const [pendingExample, setPendingExample] = useState<{ example: Example; editor: typeof editor } | null>(null);
  const [loadWithoutAsking, setLoadWithoutAsking] = useState(false);
  const [rememberTicked, setRememberTicked] = useState(false); // the box in the open dialog
  const panels = usePanelLayout(); // which of the code, bottom and sensors panels are shown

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
        onPyChange(xmlToPython(example.xml));
        setPyKey((k) => k + 1);
      } else {
        loadBlocksRef.current?.(example.xml);
      }
    },
    [onPyChange],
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
      if (isTyping(e.target)) return;
      if (e.key.startsWith("Arrow")) {
        simulation.setKey(e.key, true);
        if (simulation.getSnapshot().mode === "manual") e.preventDefault();
      } else if (e.key === "1" || e.key === "2") {
        setView((v) => ({ name: e.key === "1" ? "chase" : "top", nonce: v.nonce + 1 }));
      }
    };
    const up = (e: KeyboardEvent) => simulation.setKey(e.key, false);
    const blur = () => simulation.clearKeys();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [simulation]);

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
      if (next === "custom") {
        simulation.stop();
        builder.getState().setMode("build");
      } else {
        applyTrack(trackFromPreset(presetKey), presetKey);
      }
    },
    [source, simulation, applyTrack, presetKey],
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
      if (editor === "python" && code.trim()) setPyOutput("");
      simulation.run(editor, code);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't run that program.");
    }
  }, [simulation, editor, pyCode]);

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
          actions={<PanelToggles layout={panels} />}
        />
      }
      left={
        <>
          {/* Both stay mounted so switching keeps the Blockly workspace and the editor's undo history. */}
          <div className={editor === "blocks" ? "h-full" : "hidden"}>
            <BlocksEditor
              getCodeRef={getCodeRef}
              loadBlocksRef={loadBlocksRef}
              world={{ key: trackKey, track }}
              onImportWorld={(key, t) => applyTrack(t, key)}
              title={modeSwitch}
            />
          </div>
          <CodeEditor
            key={pyKey}
            className={editor === "python" ? "h-full" : "hidden"}
            title={modeSwitch}
            singleFile
            code={pyCode}
            onChange={onPyChange}
            onCopy={onCopyPython}
            onExport={onExportPython}
            onClear={() => setConfirmClear(true)}
            footer={
              <Terminal
                className="shrink-0 rounded-none border-x-0 border-b-0"
                output={pyOutput}
                label="Program output"
                placeholder="Your print() output shows here."
                rows={5}
              />
            }
          />
        </>
      }
      center={
        <WorldPanel
          simulation={simulation}
          track={track}
          trackKey={trackKey}
          view={view}
          colors={colors}
          onRun={onRun}
          editor={editor}
          ranProgram={ranProgram}
          onPickWorld={askToLoad}
          onViewChange={(name) => setView((v) => ({ name, nonce: v.nonce + 1 }))}
          source={source}
          onSourceChange={changeSource}
          onPlay={playWorld}
          onBuild={buildWorld}
        />
      }
      bottom={<EmptyBottomPanel />}
      right={
        <Dashboard
          simulation={simulation}
          track={track}
          building={building}
          trackBuilder={
            <TrackBuilderCard
              source={source}
              building={building}
              colors={pieceColors}
              onOpenMyWorld={() => changeSource("custom")}
              onBuild={buildWorld}
            />
          }
        />
      }
    >
      {/* Routes Blockly's prompt/confirm through design-system dialogs; rendered outside the panel group. */}
      <BlocklyDialogs />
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
          onPyChange(PYTHON_START);
          setPyKey((k) => k + 1);
          setConfirmClear(false);
        }}
      />
    </PanelLayout>
  );
}
