"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@nexus-tools/design-system/components/ui/dropdown-menu";
import { ChevronDown, Map as MapIcon } from "lucide-react";

import { EXAMPLES } from "@/blocks/examples";
import { TRACK_PRESETS } from "@/sim/track";

export type Example = (typeof EXAMPLES)[number];

/**
 * The one place to choose a world. Each world comes with its example program, so the list
 * shows both, and picking one hands its example to `onPick`, which asks before replacing code.
 */
export function WorldMenu({
  trackKey,
  onPick,
  disabled = false,
}: {
  trackKey: string;
  onPick: (example: Example) => void;
  /** Greyed out while the student is in My world. */
  disabled?: boolean;
}) {
  const current =
    trackKey === "custom"
      ? "Custom track"
      : trackKey === "my-world"
        ? "My world"
        : (TRACK_PRESETS[trackKey]?.name ?? "Choose a world");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button size="sm" variant="outline" disabled={disabled} aria-label={`World: ${current}`} className="w-44 justify-between">
          <span className="flex min-w-0 items-center gap-1.5">
            <MapIcon aria-hidden="true" className="text-brand-teal" />
            <span className="truncate">{current}</span>
          </span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" collisionPadding={8} className="w-72">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
          Each world opens with its example program
        </DropdownMenuLabel>
        {/* Value only shows the tick on the current world; picking goes through onPick, so Cancel changes nothing. */}
        <DropdownMenuRadioGroup value={trackKey}>
          {EXAMPLES.map((example) => (
            <DropdownMenuRadioItem
              key={example.id}
              value={example.track}
              onSelect={() => onPick(example)}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="font-medium">{TRACK_PRESETS[example.track].name}</span>
                <span className="text-muted-foreground text-xs">{example.title}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
          {trackKey === "custom" && (
            <DropdownMenuRadioItem value="custom" disabled>
              Custom track
            </DropdownMenuRadioItem>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
