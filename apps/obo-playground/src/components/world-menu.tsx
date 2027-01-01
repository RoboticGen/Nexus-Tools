"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Check, Hammer } from "lucide-react";

import { EXAMPLES } from "@/blocks/examples";
import { TRACK_PRESETS } from "@/sim/track";

export type Example = (typeof EXAMPLES)[number];

/** Only the loaded world gets a checkmark, so cancelling an example leaves the selection intact. */
export function WorldList({
  trackKey,
  onPick,
  worlds,
  onPickSaved,
}: {
  trackKey: string;
  onPick: (example: Example) => void;
  /** The open project's own worlds, listed after the presets. */
  worlds: { id: string; name: string }[];
  onPickSaved: (id: string) => void;
}) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
      {/* The rows share the height left over, so it doesn't all end up under the last one. */}
      <ul aria-label="Preset worlds" className="flex min-h-full flex-col">
        {EXAMPLES.map((example) => {
          const selected = example.track === trackKey;
          return (
            <li key={example.id} className="flex max-h-10 min-h-6 flex-1">
              <Button
                variant="ghost"
                aria-current={selected ? "true" : undefined}
                title={`Example: ${example.title}`}
                className="flex h-auto w-full justify-between px-3 py-0.5 text-left whitespace-normal aria-current:bg-brand-gold/30 focus-visible:ring-inset"
                onClick={() => onPick(example)}
              >
                {TRACK_PRESETS[example.track].name}
                {selected && <Check aria-hidden="true" className="text-brand-teal" strokeWidth={3} />}
              </Button>
            </li>
          );
        })}
        {worlds.map((world) => (
          <li key={world.id} className="flex max-h-10 min-h-6 flex-1">
            <Button
              variant="ghost"
              title={`Your world: ${world.name}`}
              className="flex h-auto w-full justify-between px-3 py-0.5 text-left whitespace-normal focus-visible:ring-inset"
              onClick={() => onPickSaved(world.id)}
            >
              {world.name}
              <Hammer aria-hidden="true" className="text-brand-green" />
            </Button>
          </li>
        ))}
        {trackKey === "custom" && (
          <li className="bg-brand-gold/30 flex max-h-10 min-h-6 flex-1 items-center justify-between rounded-lg px-3 py-0.5 text-sm font-medium" aria-current="true">
            Custom track <Check aria-hidden="true" className="text-brand-teal size-4" strokeWidth={3} />
          </li>
        )}
      </ul>
    </div>
  );
}
