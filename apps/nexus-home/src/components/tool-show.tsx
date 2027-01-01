"use client";

import { Loop } from "@nexus-tools/design-system/components/loop";
import { cn } from "@nexus-tools/design-system/lib/utils";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

import { Pane } from "./pane";

import type { ToolId } from "@/lib/tools";

/** Seconds a scene lasts. */
const LENGTH = 10.5;

/**
 * Each tool's scene, in public/brand/scenes, and the pictures of its steps, in public/brand/steps.
 * `still` is the moment of the loop that the still picture shows; `from` is when the scene comes to that step.
 */
const SHOWS = {
  "obo-code": {
    shows: "A Python program draws a pentagon with a turtle",
    still: 9.4,
    steps: [
      { picture: "editor", still: 1.5, from: 0, says: "Write your code" },
      { picture: "pentagon", still: 4.5, from: 3.5, says: "Run it and watch it draw" },
      { picture: "esp32", still: 1.05, from: 8.3, says: "Send it to a real board" },
    ],
  },
  "obo-blocks": {
    shows: "Blocks snap together, become Python and light a bulb on a board",
    still: 6.35,
    steps: [
      { picture: "snap", still: 1.05, from: 0, says: "Snap blocks together" },
      { picture: "editor", still: 1.5, from: 4.2, says: "See the Python they make" },
      { picture: "bulb", still: 1, from: 5.9, says: "Run it on a real board" },
    ],
  },
  "obo-playground": {
    shows: "A robot car drives round a 3D world",
    still: 5.05,
    steps: [
      { picture: "world", still: 1.5, from: 0, says: "Build a world" },
      { picture: "program", still: 1.55, from: 3, says: "Program the car" },
      { picture: "car", still: 0.45, from: 4.6, says: "Watch it drive" },
    ],
  },
  "obo-lab": {
    shows: "Parts are wired on a board, and a program turns them into a traffic light",
    still: 9.3,
    steps: [
      { picture: "wire", still: 1.15, from: 0, says: "Wire the parts" },
      { picture: "run", still: 1.45, from: 3, says: "Write the code and run it" },
      { picture: "traffic", still: 1.05, from: 6, says: "Watch it work" },
    ],
  },
};

/** A tool at work, over the three steps it takes. */
export function ToolShow({ tool, cut }: { tool: ToolId; cut: "bl" | "br" }) {
  const { shows, still, steps } = SHOWS[tool];
  const stepAt = (seconds: number) => steps.filter(({ from }) => seconds >= from).length - 1;
  const [step, setStep] = useState(() => stepAt(still));
  return (
    <Pane
      cut={cut}
      className="p-5 sm:p-8"
      island={
        <div className="text-muted-foreground flex items-center justify-between gap-2">
          {steps.map(({ picture, still, says }, index) => (
            <span key={says} className="contents">
              {index > 0 && <ArrowRight aria-hidden="true" className="size-4 shrink-0" />}
              <span role="img" aria-label={says} className={cn("dark:bg-accent bg-background flex h-14 w-20 min-w-0 items-center justify-center rounded-xl p-1 transition-colors duration-300", index === step && "bg-brand-gold!")}>
                <Loop src={`/brand/steps/${picture}`} still={still} playing={index === step} className="size-full" />
              </span>
            </span>
          ))}
        </div>
      }
    >
      <div role="img" aria-label={shows}>
        <Loop src={`/brand/scenes/${tool}`} still={still} length={LENGTH} onTime={(seconds) => setStep(stepAt(seconds))} className="aspect-[5/3]" />
      </div>
      {/* In the middle of the room beside the cutout, level with the island in it. */}
      <p className={cn("mt-5 text-center text-lg font-bold md:mt-10 md:-mb-5 md:flex md:h-14 md:items-center md:justify-center md:text-xl", cut === "bl" ? "md:pl-85" : "md:pr-85")}>
        <span key={step} className="transition-opacity duration-300 starting:opacity-0">
          {steps[step].says}
        </span>
      </p>
    </Pane>
  );
}
