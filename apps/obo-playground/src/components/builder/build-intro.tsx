"use client";

import { Hand, Move3d, MoveHorizontal, Paintbrush, RotateCw, Trash2, Undo2 } from "lucide-react";

const HINTS = [
  { icon: Hand, keys: ["Drag"], text: "pieces into the world" },
  { icon: MoveHorizontal, keys: ["Drag"], text: "a faint wall to build a row" },
  { icon: Move3d, keys: ["Drag"], text: "a piece to move it" },
  { icon: Paintbrush, keys: ["Shift", "Drag"], text: "over pieces to select many" },
  { icon: RotateCw, keys: ["R", "⟳"], text: "turn" },
  { icon: Trash2, keys: ["Del", "🗑"], text: "delete" },
  { icon: Undo2, keys: ["Ctrl+Z"], text: "undo" },
] as const;

export function Key({ children }: { children: string }) {
  return <kbd className="bg-muted text-foreground rounded-md border px-1.5 py-0.5 font-mono text-xs font-bold">{children}</kbd>;
}

/**
 * Shown for a few seconds on entering Build mode, like the Manual mode intro, and again from the
 * toolbar's help button. Always mounted, so opacity fades it both in and out.
 */
export function BuildIntro({ show }: { show: boolean }) {
  return (
    <div
      aria-hidden={!show}
      className={`@container pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 p-4 transition-opacity duration-300 motion-reduce:transition-none ${
        show ? "opacity-100" : "opacity-0"
      }`}
    >
      <p className="text-foreground text-center text-3xl font-bold drop-shadow @md:text-5xl @2xl:text-6xl">BUILD MODE</p>
      <ul className="bg-card/85 flex max-w-md flex-col gap-2 rounded-xl border p-3 shadow-sm backdrop-blur">
        {HINTS.map(({ icon: Icon, keys, text }) => (
          <li key={text} className="flex items-center gap-2 text-sm">
            <Icon aria-hidden="true" className="text-brand-teal size-5 shrink-0" />
            {keys.map((k) => (
              <Key key={k}>{k}</Key>
            ))}
            <span>{text}</span>
          </li>
        ))}
        <li className="text-muted-foreground text-xs">Drag the floor to look around, right-drag to move across it. Pinch or scroll to zoom.</li>
      </ul>
    </div>
  );
}
