"use client";

import { useEffect, useMemo, useState } from "react";

import { uploadScene } from "@/builder/glb-upload";

import { buildPiece, disposePiece, makeGhost, type PieceColors } from "./meshes";
import { ParkedOboCar } from "../obo-car";

import type { PieceDef } from "@/builder/catalog";
import type * as THREE from "three";

function BuiltPiece({ def, colors, ghost, ghostOpacity }: { def: PieceDef; colors: PieceColors; ghost: boolean; ghostOpacity?: number }) {
  const obj = useMemo(() => {
    const o = buildPiece(def, colors);
    if (ghost) makeGhost(o, ghostOpacity);
    return o;
  }, [def, colors, ghost, ghostOpacity]);
  useEffect(() => () => disposePiece(obj), [obj]);
  return <primitive object={obj} />;
}

function UploadedPiece({ def, ghost }: { def: PieceDef; ghost: boolean }) {
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  const key = def.model!.key;
  useEffect(() => {
    let live = true;
    uploadScene(key)
      .then((scene) => {
        if (!live) return;
        const copy = scene.clone(true);
        copy.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) mesh.castShadow = !ghost;
        });
        if (ghost) makeGhost(copy);
        setObj(copy);
      })
      .catch(() => live && setObj(null));
    return () => {
      live = false;
    };
  }, [key, ghost]);
  if (!obj) {
    // not loaded (yet): its collider box stands in
    const { hx, hy, h } = def.footprint;
    return (
      <mesh position-y={h / 2}>
        <boxGeometry args={[hx * 2, h, hy * 2]} />
        <meshStandardMaterial color="#939598" transparent opacity={ghost ? 0.5 : 1} />
      </mesh>
    );
  }
  return <primitive object={obj} position={def.model!.offset} scale={def.model!.scale} />;
}

/** How a piece looks, in its own frame (three axes); the caller positions and turns it. */
export function PieceVisual({
  def,
  colors,
  ghost = false,
  ghostOpacity,
}: {
  def: PieceDef;
  colors: PieceColors;
  ghost?: boolean;
  /** How see-through a ghost is; rows being drawn are fainter than a piece being dragged. */
  ghostOpacity?: number;
}) {
  if (def.kind === "robot") return <ParkedOboCar />;
  if (def.model) return <UploadedPiece def={def} ghost={ghost} />;
  return <BuiltPiece def={def} colors={colors} ghost={ghost} ghostOpacity={ghostOpacity} />;
}
