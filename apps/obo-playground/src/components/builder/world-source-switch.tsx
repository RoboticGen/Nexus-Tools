"use client";

import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";
import { Globe, Hammer } from "lucide-react";

export type WorldSource = "preset" | "custom";

/** Preset worlds or the student's own; replaces picking "Custom track" from the world list. */
export function WorldSourceSwitch({
  value,
  onChange,
  className,
}: {
  value: WorldSource;
  onChange: (v: WorldSource) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      onValueChange={(v) => v && onChange(v as WorldSource)}
      aria-label="Which world"
      className={className}
    >
      <ToggleGroupItem value="preset" title="Pick one of the ready-made worlds">
        <Globe aria-hidden="true" className="text-brand-teal" />
        Preset worlds
      </ToggleGroupItem>
      <ToggleGroupItem value="custom" title="Build your own world from pieces">
        <Hammer aria-hidden="true" className="text-brand-green" />
        My world
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
