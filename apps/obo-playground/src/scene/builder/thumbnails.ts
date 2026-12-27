// Palette pictures: each piece rendered once, three-quarter view, by one small off-screen renderer.
// A canvas per tile would run out of WebGL contexts; one renderer and a cache don't.

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { uploadScene } from "@/builder/glb-upload";

import { buildPiece, disposePiece, type PieceColors } from "./meshes";

import type { PieceDef } from "@/builder/catalog";

const SIZE = 128;
const cache = new Map<string, Promise<string>>();
let renderer: THREE.WebGLRenderer | null = null;
let carScene: Promise<THREE.Group> | null = null;

function getRenderer() {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.setPixelRatio(1);
  }
  return renderer;
}

async function objectFor(def: PieceDef, colors: PieceColors): Promise<{ obj: THREE.Object3D; own: boolean }> {
  if (def.kind === "robot") {
    carScene ??= new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync("/models/obo-car.glb")
      .then((g) => g.scene);
    return { obj: (await carScene).clone(), own: false };
  }
  if (def.model) {
    const g = (await uploadScene(def.model.key)).clone();
    g.scale.setScalar(def.model.scale);
    const wrap = new THREE.Group();
    wrap.add(g);
    return { obj: wrap, own: false };
  }
  return { obj: buildPiece(def, colors), own: true };
}

async function render(def: PieceDef, colors: PieceColors): Promise<string> {
  const { obj, own } = await objectFor(def, colors);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#888888", 2));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(1, 2, 1.5);
  scene.add(sun);
  scene.add(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.02);
  // lines lie flat, so look at them from higher up
  const dir = new THREE.Vector3(1, def.kind === "tape" ? 2.2 : 0.9, 1.2).normalize();
  const camera = new THREE.PerspectiveCamera(30, 1, radius / 10, radius * 20);
  camera.position.copy(centre).addScaledVector(dir, radius / Math.sin((15 * Math.PI) / 180));
  camera.lookAt(centre);
  const r = getRenderer();
  r.render(scene, camera);
  const url = r.domElement.toDataURL("image/png");
  if (own) disposePiece(obj);
  return url;
}

/** A PNG data URL picturing the piece; cached per piece and colour scheme. */
export function thumbnail(def: PieceDef, colors: PieceColors): Promise<string> {
  const key = `${def.id}|${colors.wall}|${colors.tape}`;
  let p = cache.get(key);
  if (!p) {
    p = render(def, colors).catch(() => "");
    cache.set(key, p);
  }
  return p;
}
