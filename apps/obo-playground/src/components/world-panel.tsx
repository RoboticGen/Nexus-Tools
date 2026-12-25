"use client";

import { Alert, AlertDescription, AlertTitle } from "@nexus-tools/design-system/components/ui/alert";
import { Badge } from "@nexus-tools/design-system/components/ui/badge";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Panel } from "@nexus-tools/design-system/components/ui/panel";
import { Spinner } from "@nexus-tools/design-system/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { ToolbarSeparator } from "@nexus-tools/design-system/components/ui/toolbar";
import { Car, Grid3x3, Joystick, Maximize2, Play, Puzzle, RotateCcw, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";

import { ARC_STEP, BLOCK, getDef, isBlock } from "@/builder/catalog";
import { builder, onlySelected } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { BuildIntro, Key } from "@/components/builder/build-intro";
import { BuilderToolbar } from "@/components/builder/builder-toolbar";
import { sceneApi } from "@/scene/builder/interaction";
import { WorldScene, type CameraView, type SceneColors } from "@/scene/world-scene";
import { useSimulationSnapshot } from "@/sim/use-simulation";

import type { Mode } from "@/sim/playground-sim";
import type { SimulationClient } from "@/sim/simulation-client";
import type { Track } from "@/sim/track";

const VIEWS = [
  { name: "chase", label: "Chase view: follow the car (1)", icon: Car },
  { name: "top", label: "Top view: the whole track (2)", icon: Grid3x3 },
] as const;

const ENGINE_BADGE = {
  idle: { tone: "neutral", label: "Simulation idle" },
  loading: { tone: "info", label: "Loading physics" },
  ready: { tone: "success", label: "MuJoCo ready" },
  error: { tone: "danger", label: "Physics failed" },
} as const;

export function WorldPanel({
  simulation,
  track,
  building,
  view,
  colors,
  onRun,
  editor,
  ranProgram,
  onViewChange,
}: {
  simulation: SimulationClient;
  track: Track;
  building: boolean;
  view: { name: CameraView; nonce: number };
  colors: SceneColors;
  onRun: () => void;
  editor: "blocks" | "python"; // the open editor
  ranProgram: "blocks" | "python"; // the program started last
  onViewChange: (name: CameraView) => void;
}) {
  const snap = useSimulationSnapshot(simulation);
  const program = (snap.running ? ranProgram : editor) === "python" ? "Python" : "blocks";
  const items = useStore(builder, (s) => s.items);
  const check = useMemo(() => checkWorld(items), [items]);

  const buildView = useStore(builder, (s) => s.cameraView);
  const engine = snap.engine;
  const badge = ENGINE_BADGE[engine];

  const mode = snap.mode;
  const [prevMode, setPrevMode] = useState(mode);
  const [showIntro, setShowIntro] = useState(false);
  if (mode !== prevMode) {
    setPrevMode(mode);
    setShowIntro(mode === "manual");
  }
  useEffect(() => {
    if (!showIntro) return;
    const timer = setTimeout(() => setShowIntro(false), 1000);
    return () => clearTimeout(timer);
  }, [showIntro]);

  // Build mode's intro: on entering it, and again from the help button. Longer than Manual's: more to read.
  const [prevBuilding, setPrevBuilding] = useState(building);
  const [buildIntro, setBuildIntro] = useState(0); // a counter bumped to show it; 0 = hidden
  if (building !== prevBuilding) {
    setPrevBuilding(building);
    setBuildIntro((n) => (building ? n + 1 : 0));
  }
  useEffect(() => {
    if (!buildIntro) return;
    const dismiss = () => setBuildIntro(0);
    const timer = setTimeout(dismiss, 1500);
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const event of events) window.addEventListener(event, dismiss, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, dismiss, true);
    };
  }, [buildIntro]);
  const selectedName = useStore(builder, (s) => {
    const it = onlySelected(s);
    return it ? (getDef(it.def)?.name ?? null) : null;
  });
  const selectedIsBlock = useStore(builder, (s) => isBlock(getDef(onlySelected(s)?.def ?? "")));
  const row = useStore(builder, (s) => s.row);
  const rowLength = row?.poses.length ?? null;
  const pieceLength = row && getDef(row.def)?.curved ? BLOCK * getDef(row.def)!.arcSteps! * ARC_STEP : BLOCK;

  return (
    <Panel
      title={
        <span className="inline-flex items-center gap-2">
          World
          <Badge tone={badge.tone} appearance="dot">
            {badge.label}
          </Badge>
        </span>
      }
      toolbarLabel="Simulation controls"
      className="h-full"
      actions={
        <div className="-mx-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 overflow-x-clip px-1">
          {/* Keep Run and Reset together when the driving mode wraps. */}
          <div data-keep-together className="flex shrink-0 flex-nowrap items-center gap-1.5">
            <Button size="sm" onClick={onRun} disabled={building} title={building ? "Press Play in the Track builder to drive in your world" : undefined}>
              {snap.running ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
              {snap.running ? "Stop" : "Run"} {program}
            </Button>
            <Button size="icon-sm" variant="outline" aria-label="Reset robot" title="Reset robot" disabled={building} onClick={() => simulation.resetCar()}>
              <RotateCcw aria-hidden="true" />
            </Button>
          </div>
          {/* The divider sits in the gap and clips outside the row when the switch wraps. */}
          <div className="relative flex shrink-0">
            <ToolbarSeparator className="absolute top-1/2 -left-2 mx-0 -translate-y-1/2" />
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={snap.mode}
              onValueChange={(v) => v && simulation.setMode(v as Mode)}
              disabled={building}
              // Let go of focus once a mode is picked: left on the switch, the arrow keys move between its
              // two buttons (roving focus) instead of only driving the car.
              onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
              aria-label="Driving mode"
            >
              <ToggleGroupItem value="program" title="Drive with your blocks">
                <Puzzle aria-hidden="true" className="text-brand-teal" />
                Program
              </ToggleGroupItem>
              <ToggleGroupItem value="manual" title="Drive with the arrow keys">
                <Joystick aria-hidden="true" className="text-brand-green" />
                Manual
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <WorldScene simulation={simulation} track={track} view={view} colors={colors} building={building} />

        {building ? (
          <>
            <BuilderToolbar onHelp={() => setBuildIntro((n) => n + 1)} />
            <div
              role="toolbar"
              aria-label="Camera"
              className="bg-card/85 absolute top-2 right-2 flex flex-col gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur"
            >
              <Button size="icon-sm" variant={buildView === "frame" ? "default" : "ghost"} aria-pressed={buildView === "frame"} aria-label="Show everything (F)" title="Show everything (F)" onClick={() => sceneApi.frame?.()}>
                <Maximize2 aria-hidden="true" className={buildView === "frame" ? undefined : "text-brand-teal"} />
              </Button>
              <Button size="icon-sm" variant={buildView === "top" ? "default" : "ghost"} aria-pressed={buildView === "top"} aria-label="Look from the top" title="Look from the top" onClick={() => sceneApi.top?.()}>
                <Grid3x3 aria-hidden="true" className={buildView === "top" ? undefined : "text-brand-teal"} />
              </Button>
            </div>
            {rowLength !== null ? (
              <Badge variant="secondary" className="pointer-events-none absolute right-2 bottom-12 font-mono tabular-nums">
                {rowLength} {rowLength === 1 ? "block" : "blocks"} · {Math.round(rowLength * pieceLength * 100)} cm
              </Badge>
            ) : (
              selectedName && (
                <Badge variant="secondary" className="pointer-events-none absolute right-2 bottom-12 h-auto max-w-[48%] whitespace-normal">
                  {selectedIsBlock ? `Tap or drag a faint ${selectedName.toLowerCase()} to build` : `Drag to move · R to turn`}
                </Badge>
              )
            )}
            <p className="bg-card/85 pointer-events-none absolute inset-x-0 bottom-2 mx-auto flex w-fit items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs shadow-sm backdrop-blur">
              <Key>Shift</Key>+<Key>Drag</Key> over pieces to select many
            </p>
            <BuildIntro show={!!buildIntro} />
            {check.robot && check.problem && (
              <Badge tone="danger" className="pointer-events-none absolute bottom-12 left-2 h-auto max-w-[48%] whitespace-normal">
                {check.problem}
              </Badge>
            )}
          </>
        ) : (
        <>
        <div className="pointer-events-none absolute top-2 right-12 left-2 flex flex-wrap gap-1.5">
          <Badge variant="secondary">
            {snap.clean
              ? `Cleaned ${Math.floor(snap.clean.fraction * 100)}% · goal ${Math.round(snap.clean.target * 100)}%`
              : snap.isMaze
                ? snap.finished ? "Goal reached" : "Find the goal"
                : snap.freeDrive
                  ? "Free drive"
                  : `Lap ${snap.lap}/${snap.totalLaps}`}
          </Badge>
          <Badge variant="secondary" className="font-mono tabular-nums">
            {snap.elapsed.toFixed(2)}s{snap.clean && ` / ${snap.clean.seconds}s`}
          </Badge>
          {!snap.freeDrive && (
            <Badge variant="secondary" className="font-mono tabular-nums">Best {snap.best ? `${snap.best.toFixed(2)}s` : "-"}</Badge>
          )}
          <Badge variant="secondary" className="font-mono tabular-nums">{Math.round(snap.speed * 100)} cm/s</Badge>
        </div>
        {/* Inside the scene, as OBO Lab does. Clicking the active view again reframes it. */}
        <div
          role="toolbar"
          aria-label="Camera view (keys 1 and 2)"
          className="bg-card/85 absolute top-2 right-2 flex flex-col gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur"
        >
          {VIEWS.map(({ name, label, icon: Icon }) => {
            const active = view.name === name;
            return (
              <Button
                key={name}
                size="icon-sm"
                variant={active ? "default" : "ghost"}
                aria-label={label}
                aria-pressed={active}
                title={label}
                onClick={() => onViewChange(name)}
              >
                <Icon aria-hidden="true" className={active ? undefined : "text-brand-teal"} />
              </Button>
            );
          })}
        </div>

        {mode === "manual" && (
          <Badge variant="secondary" className="pointer-events-none absolute bottom-2 left-2">
            <Joystick aria-hidden="true" className="text-brand-green" />
            Manual: drive with the arrow keys
          </Badge>
        )}

        {/* Manual-mode intro. Always mounted, so opacity can fade it both in and out. */}
        <div
          aria-hidden="true"
          className={`@container pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 p-4 transition-opacity duration-300 motion-reduce:transition-none ${
            showIntro ? "opacity-100" : "opacity-0"
          }`}
        >
          <p className="text-foreground text-center text-3xl font-bold drop-shadow @md:text-5xl @2xl:text-6xl">
            MANUAL MODE
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { arrow: "↑", cell: "col-start-2 row-start-1" },
              { arrow: "←", cell: "col-start-1 row-start-2" },
              { arrow: "↓", cell: "col-start-2 row-start-2" },
              { arrow: "→", cell: "col-start-3 row-start-2" },
            ].map(({ arrow, cell }) => (
              <kbd
                key={arrow}
                className={`bg-card/85 text-foreground flex size-12 items-center justify-center rounded-xl border text-2xl font-bold shadow-sm backdrop-blur @md:size-16 @md:text-4xl ${cell}`}
              >
                {arrow}
              </kbd>
            ))}
          </div>
        </div>

        {snap.countdown && (
          <div
            aria-live="assertive"
            className="text-foreground pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-bold drop-shadow"
          >
            {snap.countdown}
          </div>
        )}
        {engine === "loading" && (
          <div className="bg-background/60 absolute inset-0 flex flex-col items-center justify-center gap-3">
            <Spinner />
            <p className="text-muted-foreground text-sm">Loading the physics engine…</p>
          </div>
        )}
        {engine === "error" && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <Alert tone="danger" className="max-w-md">
              <AlertTitle>Could not load the physics engine</AlertTitle>
              <AlertDescription>Try running the program again or reset the robot.</AlertDescription>
            </Alert>
          </div>
        )}
        </>
        )}
      </div>
      </div>
    </Panel>
  );
}
