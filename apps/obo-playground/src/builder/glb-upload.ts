// Students' own .glb models: checked, scaled to the car's world, given a box collider and kept in
// memory while the page is open. A saved world keeps its models in the project's database.

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { registerUpload, unregisterUpload, type PieceDef } from "./catalog";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 0.6; // metres: bigger than this, or tinier than MIN_SIDE, is rescaled
const MIN_SIDE = 0.02;
const FIT_SIDE = 0.2;

interface UploadMeta {
  key: string;
  name: string;
  scale: number;
  offset: [number, number, number];
  size: [number, number, number]; // physics x, y and height, after scaling
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const uploads = new Map<string, { meta: UploadMeta; bytes: ArrayBuffer; scene: THREE.Group }>();

function defFor(meta: UploadMeta): PieceDef {
  const [sx, sy, h] = meta.size;
  return {
    id: `upload:${meta.key}`,
    name: meta.name,
    category: "uploads",
    kind: "object",
    paths: [],
    parts: [],
    footprint: { cx: 0, cy: 0, hx: sx / 2, hy: sy / 2, h },
    model: { key: meta.key, scale: meta.scale, offset: meta.offset },
  };
}

function parse(bytes: ArrayBuffer): Promise<THREE.Group> {
  return loader.parseAsync(bytes.slice(0), "").then((gltf) => gltf.scene);
}

/** The model's scene; draw clones of it. */
export async function uploadScene(key: string): Promise<THREE.Group> {
  const upload = uploads.get(key);
  if (!upload) throw new Error("model not found");
  return upload.scene;
}

/** Checks, scales and stores one file. Throws a message a child can act on. */
export async function addUpload(file: File): Promise<PieceDef> {
  if (!/\.glb$/i.test(file.name)) throw new Error("Pick a .glb file. Other 3D formats can't be used yet.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That model is bigger than 5 MB. Try a simpler one.");
  const bytes = await file.arrayBuffer();

  const { validateBytes } = await import("gltf-validator");
  const report = await validateBytes(new Uint8Array(bytes), { format: "glb", maxIssues: 5 }).catch(() => null);
  if (!report || report.issues.numErrors > 0) throw new Error("That file isn't a working 3D model. Try exporting it again.");

  let scene: THREE.Group;
  try {
    scene = await parse(bytes);
  } catch {
    throw new Error("That model couldn't be opened. Try exporting it again as .glb.");
  }
  const box = new THREE.Box3().setFromObject(scene);
  if (box.isEmpty()) throw new Error("That model is empty.");
  const size = box.getSize(new THREE.Vector3());
  const side = Math.max(size.x, size.z);
  const scale = side > MAX_SIDE || side < MIN_SIDE ? FIT_SIDE / side : 1;
  const centre = box.getCenter(new THREE.Vector3());
  // three is y-up; the builder's frame has x forward, y left (three's -z) and z up
  const meta: UploadMeta = {
    key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.replace(/\.glb$/i, "").slice(0, 24) || "My model",
    scale,
    offset: [-centre.x * scale, -box.min.y * scale, -centre.z * scale],
    size: [size.x * scale, size.z * scale, size.y * scale],
  };
  return keep(meta, bytes, scene);
}

function keep(meta: UploadMeta, bytes: ArrayBuffer, scene: THREE.Group): PieceDef {
  uploads.set(meta.key, { meta, bytes, scene });
  const def = defFor(meta);
  registerUpload(def);
  return def;
}

/** A model as saved in a project. */
interface SavedModel {
  meta: UploadMeta;
  data: string; // the .glb, base64
}

/** A model to save in a project. Null if it isn't loaded. */
export async function exportUpload(key: string): Promise<SavedModel | null> {
  const upload = uploads.get(key);
  if (!upload) return null;
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([upload.bytes]));
  });
  return { meta: upload.meta, data: url.slice(url.indexOf(",") + 1) };
}

/** Loads a model saved in a project, as if it was uploaded here. */
export async function importUpload({ meta, data }: SavedModel) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
  keep(meta, bytes, await parse(bytes));
}

export function removeUpload(def: PieceDef) {
  if (!def.model) return;
  unregisterUpload(def.id);
  uploads.delete(def.model.key);
}
