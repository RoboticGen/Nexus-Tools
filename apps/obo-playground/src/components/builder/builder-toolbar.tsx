"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { CircleHelp, Redo2, RotateCcw, RotateCw, Trash2, Undo2 } from "lucide-react";
import { useStore } from "zustand";

import { getDef } from "@/builder/catalog";
import { builder, redo, undo } from "@/builder/store";

const TURN = Math.PI / 4;

/** Big buttons over the 3D view, so building needs no keyboard on a tablet. */
export function BuilderToolbar({ onHelp }: { onHelp: () => void }) {
  const selected = useStore(builder, (s) => s.items.find((it) => it.id === s.selected));
  const canUndo = useStore(builder.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(builder.temporal, (s) => s.futureStates.length > 0);
  const s = builder.getState();
  const name = selected ? getDef(selected.def)?.name : null;
  return (
    <div
      role="toolbar"
      aria-label="Edit the world"
      className="bg-card/85 absolute top-2 left-2 flex flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur"
    >
      <Button size="icon-lg" variant="ghost" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <Undo2 aria-hidden="true" />
      </Button>
      <Button size="icon-lg" variant="ghost" aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
        <Redo2 aria-hidden="true" />
      </Button>
      <span className="bg-border mx-0.5 h-6 w-px" aria-hidden="true" />
      <Button
        size="icon-lg"
        variant="ghost"
        aria-label="Turn left (Shift+R)"
        title="Turn left (Shift+R)"
        disabled={!selected}
        onClick={() => s.rotateSelected(TURN)}
      >
        <RotateCcw aria-hidden="true" />
      </Button>
      <Button size="icon-lg" variant="ghost" aria-label="Turn right (R)" title="Turn right (R)" disabled={!selected} onClick={() => s.rotateSelected(-TURN)}>
        <RotateCw aria-hidden="true" />
      </Button>
      <Button size="icon-lg" variant="ghost" aria-label="Delete (Del)" title="Delete (Del)" disabled={!selected} onClick={() => s.removeSelected()}>
        <Trash2 aria-hidden="true" className={selected ? "text-tone-danger" : undefined} />
      </Button>
      <span className="bg-border mx-0.5 h-6 w-px" aria-hidden="true" />
      <Button size="icon-lg" variant="ghost" aria-label="How to build" title="How to build" onClick={onHelp}>
        <CircleHelp aria-hidden="true" className="text-brand-teal" />
      </Button>
      {name && <span className="text-muted-foreground px-1.5 text-xs">{name}</span>}
    </div>
  );
}
