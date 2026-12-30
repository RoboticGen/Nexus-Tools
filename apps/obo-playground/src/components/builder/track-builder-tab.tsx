"use client";

import { Input } from "@nexus-tools/design-system/components/ui/input";
import { Globe, Hammer, Play } from "lucide-react";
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

/**
 * The Track builder tab in the right panel: everything about the student's own world in one place.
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
}) {
  const buildMode = useStore(builder, (s) => s.mode);
  const items = useStore(builder, (s) => s.items);
  const worldName = useStore(builder, (s) => s.name);
  const check = useMemo(() => checkWorld(items), [items]);
  const custom = source === "custom";

  return (
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
      <ModeSwitch
        label="Which world"
        large
        value={source}
        onChange={onSourceChange}
        options={[
          { value: "preset", label: "Preset world", title: "Pick one of the ready-made worlds", icon: Globe, iconClass: "text-brand-teal" },
          { value: "custom", label: "My world", title: "Build your own world from pieces", icon: Hammer, iconClass: "text-brand-green" },
        ]}
      />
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
          {building ? (
            <Palette colors={colors} />
          ) : (
            <p className="text-muted-foreground text-sm">You&apos;re driving in your world. Press Build to change it.</p>
          )}
        </>
      ) : (
        <WorldList trackKey={trackKey} onPick={onPickWorld} />
      )}
    </div>
  );
}
