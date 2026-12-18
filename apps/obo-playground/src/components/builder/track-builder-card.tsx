"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@nexus-tools/design-system/components/ui/card";
import { Hammer } from "lucide-react";

import { Palette } from "./palette";

import type { WorldSource } from "./world-source-switch";
import type { PieceColors } from "@/scene/builder/meshes";

/**
 * The Track builder card in the dashboard column: the pieces while building, and otherwise a way
 * into building, so the card is always where students expect it.
 */
export function TrackBuilderCard({
  source,
  building,
  colors,
  onOpenMyWorld,
  onBuild,
}: {
  source: WorldSource;
  building: boolean;
  colors: PieceColors;
  onOpenMyWorld: () => void;
  onBuild: () => void;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Track builder</CardTitle>
      </CardHeader>
      <CardContent>
        {building ? (
          <Palette colors={colors} />
        ) : source === "preset" ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted-foreground text-sm">Build your own world from walls, lines and objects.</p>
            <Button size="sm" onClick={onOpenMyWorld}>
              <Hammer aria-hidden="true" />
              Build my world
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted-foreground text-sm">You&apos;re driving in your world. Switch to Build to change it.</p>
            <Button size="sm" variant="outline" onClick={onBuild}>
              <Hammer aria-hidden="true" />
              Build
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
