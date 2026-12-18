"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Check } from "lucide-react";

import { EXAMPLES } from "@/blocks/examples";
import { TRACK_PRESETS } from "@/sim/track";

export type Example = (typeof EXAMPLES)[number];

/** Only the loaded world gets a checkmark, so cancelling an example leaves the selection intact. */
export function WorldList({ trackKey, onPick }: { trackKey: string; onPick: (example: Example) => void }) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
      <ul aria-label="Preset worlds" className="space-y-0.5">
        {EXAMPLES.map((example) => {
          const selected = example.track === trackKey;
          return (
            <li key={example.id}>
              <Button
                variant="ghost"
                aria-current={selected ? "true" : undefined}
                title={`Example: ${example.title}`}
                className="flex h-auto min-h-8 w-full justify-between px-3 py-1.5 text-left whitespace-normal aria-current:bg-muted focus-visible:ring-inset"
                onClick={() => onPick(example)}
              >
                {TRACK_PRESETS[example.track].name}
                {selected && <Check aria-hidden="true" className="text-brand-teal" strokeWidth={3} />}
              </Button>
            </li>
          );
        })}
        {trackKey === "custom" && (
          <li className="bg-muted flex min-h-8 items-center justify-between rounded-lg px-3 py-1.5 text-sm font-medium" aria-current="true">
            Custom track <Check aria-hidden="true" className="text-brand-teal size-4" strokeWidth={3} />
          </li>
        )}
      </ul>
    </div>
  );
}
