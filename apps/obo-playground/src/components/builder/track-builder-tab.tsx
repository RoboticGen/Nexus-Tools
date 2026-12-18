"use client";

import { Input } from "@nexus-tools/design-system/components/ui/input";
import { Label } from "@nexus-tools/design-system/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { Hammer, Play } from "lucide-react";
import { useMemo } from "react";
import { useStore } from "zustand";

import { builder } from "@/builder/store";
import { checkWorld } from "@/builder/validate";
import { WorldList, type Example } from "@/components/world-menu";

import { Palette } from "./palette";
import { WorldSourceSwitch, type WorldSource } from "./world-source-switch";

import type { PieceColors } from "@/scene/builder/meshes";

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
      <WorldSourceSwitch value={source} onChange={onSourceChange} className="w-full shrink-0 [&>*]:flex-1" />
      {custom ? (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="world-name" className="text-muted-foreground text-xs font-normal">
                World name
              </Label>
              <Input
                id="world-name"
                value={worldName}
                maxLength={32}
                onChange={(e) => builder.getState().rename(e.target.value)}
                className="h-8 text-sm"
              />
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={buildMode}
              onValueChange={(v) => {
                if (v === "play") onPlay();
                else if (v === "build") onBuild();
              }}
              aria-label="Build or play your world"
              className="w-full [&>*]:flex-1"
            >
              <ToggleGroupItem value="build" title="Build: add and move pieces">
                <Hammer aria-hidden="true" className="text-brand-green" />
                Build
              </ToggleGroupItem>
              <ToggleGroupItem
                value="play"
                disabled={!check.ok}
                title={check.ok ? "Play: drive in your world" : (check.problem ?? undefined)}
              >
                <Play aria-hidden="true" className="text-brand-teal" />
                Play
              </ToggleGroupItem>
            </ToggleGroup>
            {check.robot && check.problem && <p className="text-muted-foreground text-xs">{check.problem}</p>}
          </div>
          <div className="border-border border-t" />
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
