import {CameraControls, ContactShadows, Environment, Lightformer, PerformanceMonitor} from '@react-three/drei';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Suspense, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {useStore, type CameraView} from '../store';
import {prefersReducedMotion} from '../motion';
import {Board} from './Board';
import {Interaction} from './Interaction';
import {ix} from './ix';
import {Parts} from './Parts';
import {Wires} from './Wires';

const VIEWS: Record<CameraView, [number, number, number, number, number, number]> = {
  angle: [-8, 150, 168, -8, 0, 14],
  top: [-8, 212, 24, -8, 0, 6],
  front: [-10, 62, 172, -10, 8, 12],
  code: [-28, 150, 165, -6, 0, 6],
};

/** a view preset, pulled back on narrow (portrait) screens so the whole board fits */
function framed(name: CameraView, aspect: number) {
  const [x, y, z, tx, ty, tz] = VIEWS[name];
  const k = aspect < 1.25 ? Math.min(2.6, 1.25 / aspect) : 1;
  return [tx + (x - tx) * k, ty + (y - ty) * k, tz + (z - tz) * k, tx, ty, tz] as const;
}

function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const view = useStore((s) => s.view);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));

  // fly in on first load
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (import.meta.env.DEV) Object.assign(window, {__cam: c});
    const [x, y, z, tx, ty, tz] = framed('angle', aspect);
    if (prefersReducedMotion()) {
      c.setLookAt(x, y, z, tx, ty, tz, false);
      return;
    }
    c.setLookAt(150, 320, 330, 0, 0, 0, false);
    c.smoothTime = 0.9;
    c.setLookAt(x, y, z, tx, ty, tz, true).then(() => {
      if (ref.current) ref.current.smoothTime = 0.28;
    });
  }, []);

  useEffect(() => {
    if (!view.nonce || !ref.current) return;
    const [x, y, z, tx, ty, tz] = framed(view.name, aspect);
    ref.current.setLookAt(x, y, z, tx, ty, tz, true);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // left-drag orbits only when it isn't grabbing a part, a hole or the knob
  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    const busy = ix.overInteractive || !!ix.drag || !!useStore.getState().placing;
    const left = busy ? 0 : 1; // ACTION.NONE / ACTION.ROTATE
    if (c.mouseButtons.left !== left) {
      c.mouseButtons.left = left;
      c.touches.one = busy ? 0 : 64; // NONE / TOUCH_ROTATE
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
  const shadowKey = useStore((s) => s.parts.length + s.wires.length);
  return (
    <Canvas
      frameloop="demand"
      dpr={dpr}
      camera={{fov: 32, near: 2, far: 3000, position: [150, 320, 330]}}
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
        <Suspense fallback={null}>
          <Board />
          <Parts />
          <Wires />
          <Interaction />
        </Suspense>
      </group>
      <mesh position-y={-0.05} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[900, 64]} />
        <meshStandardMaterial color={dark ? '#13212c' : '#e8eef3'} roughness={0.95} />
      </mesh>
      <ContactShadows key={`${shadowKey}-${dark}`} position={[0, 0, 0]} scale={300} resolution={512} blur={2.6} opacity={dark ? 0.7 : 0.42} far={60} frames={1} color={dark ? '#000000' : '#0b2a40'} />
      <CameraRig />
      <ChipMover />
    </Canvas>
  );
}
