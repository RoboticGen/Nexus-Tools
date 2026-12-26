"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Input } from "@nexus-tools/design-system/components/ui/input";
import { Panel } from "@nexus-tools/design-system/components/ui/panel";
import { Globe, Hammer, Play, Plus, Save } from "lucide-react";
import { useMemo } from "react";
import { useStore } from "zustand";

import { builder } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { ModeSwitch } from "@/components/mode-switch";
import { WorldList, type Example } from "@/components/world-menu";

import { Palette } from "./palette";

import type { PieceColors } from "@/scene/builder/meshes";

/** Preset worlds or the student's own. */
export type WorldSource = "preset" | "custom";

const SOURCES = [
  { value: "preset", label: "Preset world", title: "Pick one of the ready-made worlds", Icon: Globe },
  { value: "custom", label: "My world", title: "Build your own world from pieces", Icon: Hammer },
] as const;

/**
 * The worlds panel at the bottom right: everything about the student's own world in one place.
 * Preset worlds or My world, the world's name, Build or Play, then the pieces while building.
 */
export function TrackBuilderTab({
  source,
  trackKey,
  onPickWorld,
  building,
  colors,
  onSourceChange,
  onPlay,
  onBuild,
  worlds,
  onPickSaved,
  saving,
  onNameBlur,
}: {
  source: WorldSource;
  trackKey: string;
  onPickWorld: (example: Example) => void;
  building: boolean;
  colors: PieceColors;
  onSourceChange: (source: WorldSource) => void;
  /** Builds the student's world into the sim and drives it. */
  onPlay: () => void;
  onBuild: () => void;
  /** The open project's own worlds. */
  worlds: { id: string; name: string }[];
  onPickSaved: (id: string) => void;
  /** Saving the world in the open project; null for guests. */
  saving: { saved: boolean; projectOpen: boolean; onSave: () => void; onNew: () => void } | null;
  /** The student finished typing the world's name. */
  onNameBlur: () => void;
}) {
  const buildMode = useStore(builder, (s) => s.mode);
  const items = useStore(builder, (s) => s.items);
  const worldName = useStore(builder, (s) => s.name);
  const check = useMemo(() => checkWorld(items), [items]);
  const custom = source === "custom";

  // The open one is part of the pane; the other stands in the cutout, always on its own side.
  const [open, other] = SOURCES.map(({ value, label, title, Icon }) => (
    <Button key={value} size="sm" variant={value === source ? "secondary" : "outline"} aria-pressed={value === source} title={title} onClick={() => onSourceChange(value)}>
      <Icon aria-hidden="true" />
      {label}
    </Button>
  )).sort((a) => (a.key === source ? -1 : 1));

  return (
    <Panel main cut={custom ? "tl" : "tr"} toolbarLabel="Which world" title={open} actions={other} className="h-full">
      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
        {custom ? (
          <>
            <div className="mb-1.5 flex items-center gap-3">
              <Input
                aria-label="World name"
                title="World name"
                placeholder="World name"
                value={worldName}
                maxLength={32}
                onChange={(e) => builder.getState().rename(e.target.value)}
                onBlur={onNameBlur}
                className="h-7 min-w-0 flex-1 text-sm"
              />
              <ModeSwitch
                label="Build or play your world"
                value={buildMode}
                onChange={(mode) => (mode === "play" ? onPlay() : onBuild())}
                options={[
                  { value: "build", label: "Build", title: "Build: add and move pieces", icon: Hammer, iconClass: "text-brand-green" },
                  { value: "play", label: "Play", title: check.problem ?? "Play: drive in your world", icon: Play, iconClass: "text-brand-teal", disabled: !check.ok },
                ]}
              />
            </div>
            {saving &&
              (saving.saved ? (
                <Button size="sm" variant="outline" className="shrink-0" onClick={saving.onNew} title="This world is saved. Start a new, empty one.">
                  <Plus aria-hidden="true" />
                  New world
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="shrink-0"
                  disabled={!saving.projectOpen || !items.length}
                  onClick={saving.onSave}
                  title={!saving.projectOpen ? "Open a project, or save your work as one, first" : items.length ? "Save this world in your project" : "Add a piece first"}
                >
                  <Save aria-hidden="true" />
                  Save world
                </Button>
              ))}
            {building ? (
              <Palette colors={colors} />
            ) : (
              <p className="text-muted-foreground text-sm">You&apos;re driving in your world. Press Build to change it.</p>
            )}
          </>
        ) : (
          <WorldList trackKey={trackKey} onPick={onPickWorld} worlds={worlds} onPickSaved={onPickSaved} />
        )}
      </div>
    </Panel>
  );
}
