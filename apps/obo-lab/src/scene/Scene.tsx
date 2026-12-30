import {CameraControls, ContactShadows, Environment, Lightformer, PerformanceMonitor} from '@react-three/drei';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Suspense, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';

import {prefersReducedMotion} from '../motion';
import {useStore, type CameraView} from '../store';
import {BatteryPack} from './Battery';
import {Board} from './Board';
import {Breadboards} from './Breadboards';
import {Interaction} from './Interaction';
import {ix} from './ix';
import {DESK_BODY, deskBodyAt} from './PartModels';
import {Parts} from './Parts';
import {Wires} from './Wires';
import {boardRect} from '../circuit/boards';

const VIEWS: Record<CameraView, [number, number, number, number, number, number]> = {
  angle: [0, 150, 168, 0, 0, 14],
  top: [0, 212, 24, 0, 0, 6],
  front: [0, 62, 172, 0, 8, 12],
  code: [-20, 150, 165, 0, 0, 6],
};

const FOV = 32;

/** the part of the stage nothing covers: right of the parts tray (or above it on phones) and
 *  above the hint dock, in pixels */
function freeArea(canvas: HTMLCanvasElement) {
  const stage = canvas.closest('.stage')?.getBoundingClientRect();
  if (!stage || !stage.width) return null;
  let left = 0;
  let bottom = 0;
  const tray = document.querySelector('.stage:not(.show-diagram) .tray')?.getBoundingClientRect();
  if (tray && tray.width) {
    if (tray.height > stage.height / 2) left = tray.right - stage.left;
    else bottom = stage.bottom - tray.top;
  }
  const dock = document.querySelector('.dock')?.getBoundingClientRect();
  if (dock && dock.height) bottom = Math.max(bottom, stage.bottom - dock.top);
  return {left, bottom, w: stage.width - left, h: stage.height - bottom, H: stage.height};
}

/** a view preset, moved in or out so the whole board fills the free area */
function framed(name: CameraView, canvas: HTMLCanvasElement) {
  const [x, y, z, tx, ty, tz] = VIEWS[name];
  const free = freeArea(canvas);
  let k = 1;
  // what has to fit: the board, plus any servo or solar panel on the desk in front of it
  const box = {x0: -50, x1: 50, z0: -50, z1: 50};
  for (const p of useStore.getState().parts)
    if (p.type in DESK_BODY) {
      const b = deskBodyAt(p);
      const d = DESK_BODY[p.type]!;
      box.x0 = Math.min(box.x0, b.x - d.width - 1);
      box.x1 = Math.max(box.x1, b.x + d.width + 1);
      box.z1 = Math.max(box.z1, b.z + d.half + 6);
    }
  for (const b of useStore.getState().boards) {
    const r = boardRect(b);
    box.x0 = Math.min(box.x0, r.x0);
    box.x1 = Math.max(box.x1, r.x1);
    box.z0 = Math.min(box.z0, r.z0);
    box.z1 = Math.max(box.z1, r.z1);
  }
  const dx = (box.x0 + box.x1) / 2;
  const dz = ((box.z0 + box.z1) / 2) * 0.9;
  if (free) {
    const span = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // the near edge looks wider than the far one in perspective: allow for it
    const w = (box.x1 - box.x0) * (name === 'top' ? 1.12 : 1.3);
    const h = (box.z1 - box.z0) * (name === 'top' ? 1.04 : 0.92);
    const d = Math.max((w * free.H) / (0.9 * free.w * span), (h * free.H) / (0.9 * free.h * span));
    k = THREE.MathUtils.clamp(d / Math.hypot(x - tx, y - ty, z - tz), 0.8, 3);
  }
  return [tx + dx + (x - tx) * k, ty + (y - ty) * k, tz + dz + (z - tz) * k, tx + dx, ty, tz + dz] as const;
}

/** slide the view with a focal offset so the board sits in the middle of the free area */
function centreInFreeArea(c: CameraControls, canvas: HTMLCanvasElement, distance: number) {
  const free = freeArea(canvas);
  if (!free) return;
  const perPx = (2 * distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / free.H;
  c.setFocalOffset((-free.left / 2) * perPx, (-free.bottom / 2) * perPx, 0, false);
}

function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const view = useStore((s) => s.view);
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const scene = useThree((s) => s.scene);
  const centre = (name: CameraView) => {
    const [x, y, z, tx, ty, tz] = framed(name, canvas);
    if (ref.current) centreInFreeArea(ref.current, canvas, Math.hypot(x - tx, y - ty, z - tz));
  };
  // a servo, solar panel or breadboard appearing or leaving changes what has to fit in view
  const hasServo = useStore((s) => `${s.parts.some((p) => p.type in DESK_BODY)}-${s.boards.length}`);
  const firstServo = useRef(true);
  useEffect(() => {
    if (firstServo.current) {
      firstServo.current = false;
      return;
    }
    const v = useStore.getState().view.name;
    const [x, y, z, tx, ty, tz] = framed(v, canvas);
    centre(v);
    ref.current?.setLookAt(x, y, z, tx, ty, tz, true);
  }, [hasServo]); // eslint-disable-line react-hooks/exhaustive-deps

  // placing a breadboard needs desk space around the OBO PLAY: pull the camera back
  const placingBoard = useStore((s) => s.placingBoard);
  useEffect(() => {
    const c = ref.current;
    if (!placingBoard || !c) return;
    const want = framed('angle', canvas);
    const far = Math.hypot(want[0] - want[3], want[1] - want[4], want[2] - want[5]) * (placingBoard === 'full' ? 2.1 : 1.75);
    if (c.distance < far) c.dollyTo(far, true);
  }, [placingBoard]); // eslint-disable-line react-hooks/exhaustive-deps

  // when the window or the code panel resizes, fit the board to the new space again, unless the
  // student has moved the camera themselves (then only keep it centred)
  const userMoved = useRef(false);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const name = useStore.getState().view.name;
    centre(name);
    if (!userMoved.current && !useStore.getState().placingBoard) {
      const [x, y, z, tx, ty, tz] = framed(name, canvas);
      c.setLookAt(x, y, z, tx, ty, tz, true);
    }
    invalidate();
  }, [size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    userMoved.current = false;
  }, [view]);

  // fly in on first load
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (process.env.NODE_ENV === 'development') Object.assign(window, {__cam: c, __scene: scene});
    const [x, y, z, tx, ty, tz] = framed('angle', canvas);
    centre('angle');
    if (prefersReducedMotion()) {
      c.setLookAt(x, y, z, tx, ty, tz, false);
      return;
    }
    c.setLookAt(150, 320, 330, 0, 0, 0, false);
    c.smoothTime = 0.9;
    c.setLookAt(x, y, z, tx, ty, tz, true).then(() => {
      if (ref.current) ref.current.smoothTime = 0.28;
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!view.nonce || !ref.current) return;
    const [x, y, z, tx, ty, tz] = framed(view.name, canvas);
    centre(view.name);
    ref.current.setLookAt(x, y, z, tx, ty, tz, true);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // left-drag orbits only when it isn't grabbing a part, a hole or the knob; in the top view it
  // pans instead, so the view stays top-down
  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    const s = useStore.getState();
    const busy = ix.overInteractive || !!ix.drag || !!ix.boardDrag || !!s.placing || !!s.placingBoard;
    const top = s.view.name === 'top';
    const left = busy ? 0 : top ? 2 : 1; // ACTION.NONE / TRUCK / ROTATE
    if (c.mouseButtons.left !== left) {
      c.mouseButtons.left = left;
      c.touches.one = busy ? 0 : top ? 128 : 64; // NONE / TOUCH_TRUCK / TOUCH_ROTATE
    }
  });

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={70}
      maxDistance={900}
      maxPolarAngle={Math.PI * 0.46}
      smoothTime={0.28}
      draggingSmoothTime={0.08}
      dollyToCursor
      onChange={() => invalidate()}
      onControlStart={() => {
        userMoved.current = true;
      }}
    />
  );
}

/** moves the DOM sensor chips to their 3D anchors whenever a frame renders */
function ChipMover() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const v = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    ix.repositionChips = invalidate;
    return () => {
      ix.repositionChips = null;
    };
  }, [invalidate]);
  useFrame(() => {
    for (const {el, at} of ix.chips.values()) {
      v.copy(at).project(camera);
      const hidden = v.z > 1;
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
      el.style.visibility = hidden ? 'hidden' : 'visible';
    }
  });
  return null;
}

export function Scene() {
  const [dpr, setDpr] = useState(Math.min(2, window.devicePixelRatio));
  const dark = useStore((s) => s.theme === 'dark');
  const shadowKey = useStore((s) => `${s.parts.length}:${s.wires.length}:${!!s.battery}:${s.boards.map((b) => `${b.x},${b.z}`).join(';')}`);
  return (
    <Canvas
      frameloop="demand"
      // R3F debounces resizes by 50 ms by default, so the board only reframed after the code panel finished sliding
      resize={{debounce: 0}}
      dpr={dpr}
      camera={{fov: FOV, near: 2, far: 3000, position: [150, 320, 330]}}
      gl={{antialias: true, powerPreference: 'high-performance', alpha: true}}
      onCreated={({gl}) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(Math.min(2, window.devicePixelRatio))} />
      <hemisphereLight args={dark ? ['#cfe3f2', '#0b1620', 0.45] : ['#ffffff', '#c9d6e2', 0.6]} />
      <directionalLight position={[-80, 220, 120]} intensity={dark ? 1.35 : 1.6} />
      <directionalLight position={[160, 90, -120]} intensity={0.45} color="#cfe8ff" />
      <Suspense fallback={null}>
        <Environment resolution={128} frames={1}>
          <Lightformer intensity={2.2} position={[0, 5, -9]} scale={[10, 5, 1]} />
          <Lightformer intensity={1.2} position={[-6, 2, 4]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} color="#e6f3ff" />
          <Lightformer intensity={0.8} position={[6, 3, 4]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
          <Lightformer form="ring" intensity={1.5} position={[0, 8, 2]} scale={4} />
        </Environment>
      </Suspense>
      <group>
        {/* the board shows first; parts (some load their models) follow in their own boundary */}
        <Suspense fallback={null}>
          <Board />
          <Breadboards />
        </Suspense>
        <Suspense fallback={null}>
          <Parts />
          <Wires />
          <BatteryPack />
          <Interaction />
        </Suspense>
      </group>
      <mesh position-y={-0.05} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[900, 64]} />
        <meshStandardMaterial color={dark ? '#13212c' : '#e8eef3'} roughness={0.95} />
      </mesh>
      <ContactShadows key={`${shadowKey}-${dark}`} position={[0, 0, 0]} scale={500} resolution={1024} blur={2.6} opacity={dark ? 0.7 : 0.42} far={60} frames={1} color={dark ? '#000000' : '#0b2a40'} />
      <CameraRig />
      <ChipMover />
    </Canvas>
  );
}
