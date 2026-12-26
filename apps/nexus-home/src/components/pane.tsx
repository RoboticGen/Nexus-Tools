"use client";

import { usePaneShape } from "@nexus-tools/design-system/hooks/use-pane-shape";
import { cn } from "@nexus-tools/design-system/lib/utils";
import { useRef } from "react";

interface Props {
  className?: string;
  /** What stands in the cutout. Without it, the pane is whole. */
  island?: React.ReactNode;
  /** The island is several of its own making, not one. On a tablet they take the whole row under the pane. */
  bare?: boolean;
  /** The corner that is cut out. On a phone the island stands under the pane instead. */
  cut?: "bl" | "br";
  /** A picture that the pane's outline crops. */
  behind?: React.ReactNode;
  children: React.ReactNode;
}

/** A pane in one colour, with a cutout for an island in one of its corners. */
export function Pane({ className, island, bare, cut = "br", behind, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  usePaneShape(ref);
  return (
    <div ref={ref} className="relative flex flex-col text-white">
      <div aria-hidden="true" className="bg-pane absolute inset-0 overflow-hidden rounded-[2.5rem] [clip-path:var(--shape)]">
        {behind}
      </div>
      <div className={cn("relative flex-1", className)}>{children}</div>
      {island && (
        <div data-cut={cut} className={cn("relative w-full pt-3 md:absolute md:bottom-0 md:w-auto", cut === "br" ? "md:right-0 md:pl-3" : "md:left-0 md:pr-3", bare && "md:max-lg:w-full md:max-lg:pr-0")}>
          <div className={cn("text-foreground rounded-3xl", !bare && "glass bg-muted/40 p-3")}>{island}</div>
        </div>
      )}
    </div>
  );
}
