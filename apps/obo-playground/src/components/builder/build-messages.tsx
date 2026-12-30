"use client";

import { Toaster } from "@nexus-tools/design-system/components/ui/sonner";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { ARC_STEP, BLOCK, getDef, isBlock } from "@/builder/catalog";
import { builder, onlySelected, type BuilderState } from "@/builder/store";
import { Key } from "@/components/builder/build-intro";

const TOASTER = "build";

function rowMessage({ row }: BuilderState) {
  if (!row) return null;
  const def = getDef(row.def);
  const length = row.poses.length * (def?.curved ? BLOCK * def.arcSteps! * ARC_STEP : BLOCK);
  return `${row.poses.length} ${row.poses.length === 1 ? "block" : "blocks"} · ${Math.round(length * 100)} cm`;
}

function pieceMessage(s: BuilderState) {
  const def = getDef(onlySelected(s)?.def ?? "");
  if (s.selected.length > 1) return "[Drag] to move them · [Delete] to remove them";
  if (!def) return null;
  return isBlock(def) ? `Tap or drag a faint ${def.name.toLowerCase()} to build` : "[Drag] to move · [R] to turn · [Delete] to remove";
}

/** Build mode's message at the bottom of the 3D view: one at a time, for as long as it applies. It moves like the app's notices. */
export function BuildMessages({ problem }: { problem: string | null }) {
  const row = useStore(builder, rowMessage);
  const piece = useStore(builder, pieceMessage);
  const several = useStore(builder, (s) => s.selected.length > 1);
  // Whoever has selected several pieces doesn't need the tip any more.
  const [knowsTip, setKnowsTip] = useState(false);
  if (several && !knowsTip) setKnowsTip(true);
  const tip = knowsTip ? null : "[Shift] + [Drag] over pieces to select many";

  // The most important first.
  const [name, text] = Object.entries({ row, problem, piece, tip }).find(([, message]) => message) ?? [];
  const id = name && `${TOASTER}-${name}`;
  useEffect(() => {
    if (id) return () => void toast.dismiss(id);
  }, [id]);
  useEffect(() => {
    // [Words in brackets] are keys.
    const parts = text?.split(/\[(.+?)\]/).map((part, i) => (i % 2 ? <Key key={i}>{part}</Key> : part));
    if (id) toast(parts, { id, toasterId: TOASTER, duration: Infinity });
  }, [id, text]);

  return (
    <Toaster
      id={TOASTER}
      position="bottom-center"
      visibleToasts={1}
      offset={8}
      mobileOffset={8}
      style={{ position: "absolute", zIndex: 1, "--width": "min(22rem, calc(100% - 1rem))" } as React.CSSProperties}
      toastOptions={{
        unstyled: true,
        className: "bg-card pointer-events-none! flex min-h-10 w-full items-center justify-center rounded-xl border px-3 text-center text-xs leading-tight shadow-sm",
      }}
    />
  );
}
