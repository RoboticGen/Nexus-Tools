"use client";

import { Alert, AlertDescription, AlertTitle } from "@nexus-tools/design-system/components/ui/alert";
import { Badge } from "@nexus-tools/design-system/components/ui/badge";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Panel } from "@nexus-tools/design-system/components/ui/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@nexus-tools/design-system/components/ui/select";
import { Spinner } from "@nexus-tools/design-system/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { ToolbarSeparator } from "@nexus-tools/design-system/components/ui/toolbar";
import { Car, Grid3x3, Joystick, Map as MapIcon, Play, Puzzle, RotateCcw, Square } from "lucide-react";

import { WorldScene, type CameraView, type SceneColors } from "@/scene/world-scene";
import { TRACK_PRESETS, type Track } from "@/sim/track";
import { useSimulationSnapshot } from "@/sim/use-simulation";

import type { Mode } from "@/sim/playground-sim";
import type { SimulationClient } from "@/sim/simulation-client";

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
  onTrackChange,
  onViewChange,
}: {
  simulation: SimulationClient;
  track: Track;
  trackKey: string;
  view: { name: CameraView; nonce: number };
  colors: SceneColors;
  onRun: () => void;
  editor: "blocks" | "python"; // the open editor
  ranProgram: "blocks" | "python"; // the program started last
  onTrackChange: (key: string) => void;
  onViewChange: (name: CameraView) => void;
}) {
  const snap = useSimulationSnapshot(simulation);
  const program = (snap.running ? ranProgram : editor) === "python" ? "Python" : "blocks";
  const engine = snap.engine;
  const badge = ENGINE_BADGE[engine];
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
          <Select value={trackKey} onValueChange={onTrackChange}>
            <SelectTrigger size="sm" aria-label="Track" className="w-44">
              <MapIcon aria-hidden="true" className="text-brand-teal" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(TRACK_PRESETS).map(([key, p]) => (
                <SelectItem key={key} value={key}>
                  {p.name}
                </SelectItem>
              ))}
              {trackKey === "custom" && <SelectItem value="custom">Custom track</SelectItem>}
            </SelectContent>
          </Select>
          <ToolbarSeparator />
          <Button size="sm" onClick={onRun}>
            {snap.running ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
            {snap.running ? "Stop" : "Run"} {program}
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Reset robot" title="Reset robot" onClick={() => simulation.resetCar()}>
            <RotateCcw aria-hidden="true" />
          </Button>
          <ToolbarSeparator />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={snap.mode}
            onValueChange={(v) => v && simulation.setMode(v as Mode)}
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
      <div className="relative h-full min-h-0">
        <WorldScene simulation={simulation} track={track} view={view} colors={colors} />

        <div className="pointer-events-none absolute top-2 right-12 left-2 flex flex-wrap gap-1.5">
          <Badge variant="secondary">
            {snap.clean
              ? `Cleaned ${Math.floor(snap.clean.fraction * 100)}% · goal ${Math.round(snap.clean.target * 100)}%`
              : snap.isMaze
                ? snap.finished ? "Goal reached" : "Find the goal"
                : `Lap ${snap.lap}/${snap.totalLaps}`}
          </Badge>
          <Badge variant="secondary" className="font-mono tabular-nums">
            {snap.elapsed.toFixed(2)}s{snap.clean && ` / ${snap.clean.seconds}s`}
          </Badge>
          <Badge variant="secondary" className="font-mono tabular-nums">Best {snap.best ? `${snap.best.toFixed(2)}s` : "-"}</Badge>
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
        {snap.mode === "manual" && (
          <p className="bg-card/80 text-muted-foreground pointer-events-none absolute bottom-2 left-2 rounded-md px-2 py-1 text-xs">
            Manual: drive with the arrow keys
          </p>
        )}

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
      </div>
    </Panel>
  );
}
