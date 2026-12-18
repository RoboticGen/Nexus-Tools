"use client";

import { Alert, AlertDescription, AlertTitle } from "@nexus-tools/design-system/components/ui/alert";
import { Badge } from "@nexus-tools/design-system/components/ui/badge";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Input } from "@nexus-tools/design-system/components/ui/input";
import { Panel } from "@nexus-tools/design-system/components/ui/panel";
import { Spinner } from "@nexus-tools/design-system/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { ToolbarSeparator } from "@nexus-tools/design-system/components/ui/toolbar";
import { Car, Grid3x3, Hammer, Joystick, Maximize2, Play, Puzzle, RotateCcw, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";

import { getDef } from "@/builder/catalog";
import { builder } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { BuildIntro } from "@/components/builder/build-intro";
import { BuilderToolbar } from "@/components/builder/builder-toolbar";
import { WorldSourceSwitch, type WorldSource } from "@/components/builder/world-source-switch";
import { WorldMenu, type Example } from "@/components/world-menu";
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
  trackKey,
  view,
  colors,
  onRun,
  editor,
  ranProgram,
  onPickWorld,
  onViewChange,
  source,
  onSourceChange,
  onPlay,
  onBuild,
}: {
  simulation: SimulationClient;
  track: Track;
  trackKey: string;
  view: { name: CameraView; nonce: number };
  colors: SceneColors;
  onRun: () => void;
  editor: "blocks" | "python"; // the open editor
  ranProgram: "blocks" | "python"; // the program started last
  onPickWorld: (example: Example) => void;
  onViewChange: (name: CameraView) => void;
  source: WorldSource;
  onSourceChange: (source: WorldSource) => void;
  /** Builds the student's world into the sim and drives it. */
  onPlay: () => void;
  onBuild: () => void;
}) {
  const snap = useSimulationSnapshot(simulation);
  const program = (snap.running ? ranProgram : editor) === "python" ? "Python" : "blocks";
  const buildMode = useStore(builder, (s) => s.mode);
  const items = useStore(builder, (s) => s.items);
  const worldName = useStore(builder, (s) => s.name);
  const check = useMemo(() => checkWorld(items), [items]);
  const building = source === "custom" && buildMode === "build";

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
    const timer = setTimeout(() => setBuildIntro(0), 4000);
    return () => clearTimeout(timer);
  }, [buildIntro]);
  const selectedName = useStore(builder, (s) => {
    const it = s.items.find((i) => i.id === s.selected);
    return it ? (getDef(it.def)?.name ?? null) : null;
  });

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
        <>
          <WorldSourceSwitch value={source} onChange={onSourceChange} />
          {/* a disabled control shows no tooltip, so the wrapper carries it */}
          <span title={source === "custom" ? "Switch to Preset worlds to pick one" : undefined} className="inline-flex">
            <WorldMenu trackKey={trackKey} onPick={onPickWorld} disabled={source === "custom"} />
          </span>
          {source === "custom" && (
            <Input
              aria-label="World name"
              value={worldName}
              maxLength={32}
              onChange={(e) => builder.getState().rename(e.target.value)}
              className="h-7 w-32 text-sm"
            />
          )}
          {/* only does anything in My world; greyed in presets with the reason in its title */}
          <span title={source === "preset" ? "Switch to My world to build your own" : building && !check.ok ? (check.problem ?? undefined) : undefined}>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={source === "custom" ? buildMode : ""}
              disabled={source === "preset"}
              onValueChange={(v) => {
                if (v === "play") onPlay();
                else if (v === "build") onBuild();
              }}
              aria-label="Build or play your world"
            >
              <ToggleGroupItem value="build" title="Build: add and move pieces">
                <Hammer aria-hidden="true" className="text-brand-green" />
                Build
              </ToggleGroupItem>
              <ToggleGroupItem value="play" disabled={source === "custom" && !check.ok} title={check.ok ? "Play: drive in your world" : (check.problem ?? undefined)}>
                <Play aria-hidden="true" className="text-brand-teal" />
                Play
              </ToggleGroupItem>
            </ToggleGroup>
          </span>
          <ToolbarSeparator />
          <Button size="sm" onClick={onRun} disabled={building} title={building ? "Press Play to drive in your world" : undefined}>
            {snap.running ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
            {snap.running ? "Stop" : "Run"} {program}
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Reset robot" title="Reset robot" disabled={building} onClick={() => simulation.resetCar()}>
            <RotateCcw aria-hidden="true" />
          </Button>
          <ToolbarSeparator />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={snap.mode}
            onValueChange={(v) => v && simulation.setMode(v as Mode)}
            disabled={building}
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
        </>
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
              <Button size="icon-lg" variant="ghost" aria-label="Show everything (F)" title="Show everything (F)" onClick={() => sceneApi.frame?.()}>
                <Maximize2 aria-hidden="true" className="text-brand-teal" />
              </Button>
              <Button size="icon-lg" variant="ghost" aria-label="Look from the top" title="Look from the top" onClick={() => sceneApi.top?.()}>
                <Grid3x3 aria-hidden="true" className="text-brand-teal" />
              </Button>
            </div>
            {selectedName && (
              <Badge variant="secondary" className="pointer-events-none absolute right-2 bottom-2 max-w-[48%] whitespace-normal">
                {selectedName}: drag to move · R or ⟳ to turn · Del to delete
              </Badge>
            )}
            <BuildIntro show={!!buildIntro} />
            {check.problem && (
              <Badge tone={check.robot ? "danger" : "info"} className="pointer-events-none absolute bottom-2 left-2 max-w-[48%] whitespace-normal">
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
