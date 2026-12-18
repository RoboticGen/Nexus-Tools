"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { cn } from "@nexus-tools/design-system/lib/utils";
import { Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { CATEGORIES, STATIC_PIECES, uploadDefs, type Category, type PieceDef } from "@/builder/catalog";
import { addUpload, removeUpload, restoreUploads } from "@/builder/glb-upload";
import { builder } from "@/builder/store";
import { startDrag } from "@/scene/builder/interaction";
import { type PieceColors } from "@/scene/builder/meshes";
import { thumbnail } from "@/scene/builder/thumbnails";

function Thumb({ def, colors }: { def: PieceDef; colors: PieceColors }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    void thumbnail(def, colors).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [def, colors]);
  // decorative: the tile's label names the piece
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" draggable={false} className="size-14 object-contain" /> : <span className="bg-muted size-14 rounded-md" />;
}

function Tile({ def, colors, onRemove }: { def: PieceDef; colors: PieceColors; onRemove?: () => void }) {
  const placing = useStore(builder, (s) => s.placing === def.id);
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return;
    startDrag({ def: def.id, id: null, rot: 0, offset: [0, 0], clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId });
  };
  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={placing}
        title={`${def.name}: drag it into the world, or tap it and then tap the floor`}
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            builder.getState().setPlacing(placing ? null : def.id);
          }
        }}
        // pan-y: an up-down swipe still scrolls the column; dragging sideways takes the piece out
        className={cn(
          "hover:bg-muted focus-visible:ring-ring flex w-full touch-pan-y flex-col items-center gap-0.5 rounded-lg border p-1 select-none focus-visible:ring-2 focus-visible:outline-none",
          placing ? "border-tone-success bg-tone-success/10" : "border-transparent",
        )}
      >
        <Thumb def={def} colors={colors} />
        <span className="w-full truncate text-center text-xs">{def.name}</span>
      </button>
      {onRemove && (
        <Button
          size="icon-xs"
          variant="outline"
          className="absolute -top-1 -right-1 rounded-full"
          aria-label={`Remove ${def.name}`}
          title={`Remove ${def.name}`}
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** The pieces a student builds with. Only 3D objects: every tile is a piece of the world. */
export function Palette({ colors }: { colors: PieceColors }) {
  const [category, setCategory] = useState<Category>("blocks");
  const [uploads, setUploads] = useState<PieceDef[]>(uploadDefs);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const placing = useStore(builder, (s) => s.placing);
  const items = useStore(builder, (s) => s.items);

  useEffect(() => {
    void restoreUploads().then(() => setUploads(uploadDefs()));
  }, []);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const def = await addUpload(file);
      setUploads(uploadDefs());
      toast.success(`Added “${def.name}”. Drag it into your world!`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const onRemove = async (def: PieceDef) => {
    if (items.some((it) => it.def === def.id)) {
      toast.info(`Take “${def.name}” out of your world first.`);
      return;
    }
    await removeUpload(def);
    setUploads(uploadDefs());
  };

  const defs = category === "uploads" ? uploads : STATIC_PIECES.filter((d) => d.category === category);
  const armed = placing ? [...STATIC_PIECES, ...uploads].find((d) => d.id === placing) : undefined;

  return (
    <div className="flex flex-col gap-2">
      {/* a grid, not a segmented control: six names don't fit one row of a narrow column */}
      <div role="radiogroup" aria-label="Piece type" className="grid grid-cols-3 gap-1">
        {CATEGORIES.map((c) => (
          <Button
            key={c.id}
            role="radio"
            aria-checked={category === c.id}
            size="sm"
            variant={category === c.id ? "default" : "outline"}
            className="px-1"
            onClick={() => setCategory(c.id)}
          >
            {c.name}
          </Button>
        ))}
      </div>
      {(armed || category !== "blocks") && (
        <p aria-live="polite" className="text-muted-foreground text-xs">
          {armed
            ? `Tap the floor to put down the ${armed.name.toLowerCase()}. Esc cancels.`
            : "Drag a piece into the world, or tap it, then tap the floor."}
        </p>
      )}
      <div role="list" aria-label="Pieces" className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1">
        {category === "uploads" && (
          <div role="listitem">
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              title="Add your own 3D model (.glb, up to 5 MB)"
              className="hover:bg-muted text-muted-foreground flex h-full min-h-20 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-1 text-xs disabled:opacity-50"
            >
              <Upload aria-hidden="true" className="size-6" />
              {busy ? "Checking…" : "Upload .glb"}
            </button>
            <input ref={fileInput} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        )}
        {defs.map((def) => (
          <div role="listitem" key={def.id}>
            <Tile def={def} colors={colors} onRemove={def.model ? () => void onRemove(def) : undefined} />
          </div>
        ))}
        {category === "uploads" && !uploads.length && (
          <p className="text-muted-foreground col-span-full text-xs">Your models stay in this browser.</p>
        )}
      </div>
    </div>
  );
}
