// Jumper wires: a Dupont plug on each end and a soft arched cable between them. New wires draw
// themselves in from end to end.

import {useFrame, type ThreeEvent} from '@react-three/fiber';
import {memo, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {Wire} from '../circuit/solve';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {prefersReducedMotion} from '../motion';
import {occupancy, useStore} from '../store';
import {ix} from './ix';

const PLUG_H = 6.5;
const SEGMENTS = 48;
const RADIAL = 8;

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

export function wireCurve(a: THREE.Vector3, b: THREE.Vector3, seed = 0.5) {
  const dist = a.distanceTo(b);
  const lift = Math.min(28, 4 + dist * 0.2) + (seed - 0.5) * 4;
  const top = Math.max(a.y, b.y) + lift;
  return new THREE.CubicBezierCurve3(a, new THREE.Vector3(a.x, top, a.z), new THREE.Vector3(b.x, top, b.z), b);
}

const WireView = memo(function WireView({wire}: {wire: Wire}) {
  const selected = useStore((s) => s.selection?.kind === 'wire' && s.selection.id === wire.id);
  const a = SOCKET_BY_ID.get(wire.a)!;
  const b = SOCKET_BY_ID.get(wire.b)!;
  const geo = useMemo(() => {
    const curve = wireCurve(new THREE.Vector3(a.x, a.y + PLUG_H, a.z), new THREE.Vector3(b.x, b.y + PLUG_H, b.z), hash(wire.id));
    return new THREE.TubeGeometry(curve, SEGMENTS, 0.62, RADIAL);
  }, [a, b, wire.id]);
  const mesh = useRef<THREE.Mesh>(null);
  const grow = useRef(prefersReducedMotion() ? 1 : 0);
  useFrame((state, dt) => {
    if (grow.current >= 1 || !mesh.current) return;
    grow.current = Math.min(1, grow.current + dt / 0.28);
    const k = 1 - Math.pow(1 - grow.current, 3);
    geo.setDrawRange(0, Math.ceil(SEGMENTS * k) * RADIAL * 6);
    state.invalidate();
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const st = useStore.getState();
    if (e.button !== 0 || st.wiringFrom || st.placing || st.meter) return;
    // a cable arching over a free hole must not steal the click meant for that hole
    if (st.hoverSocket && !occupancy(st.parts, st.wires).has(st.hoverSocket)) return;
    e.stopPropagation();
    useStore.setState({selection: {kind: 'wire', id: wire.id}});
  };
  const plug = (s: typeof a) => (
    <group position={[s.x, s.y, s.z]}>
      <mesh position-y={PLUG_H / 2 + 0.3}>
        <boxGeometry args={[2.5, PLUG_H, 2.5]} />
        <meshStandardMaterial color="#141416" roughness={0.6} />
      </mesh>
    </group>
  );
  return (
    <group
      onPointerDown={down}
      onPointerOver={(e) => {
        e.stopPropagation();
        ix.overInteractive = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        ix.overInteractive = false;
        document.body.style.cursor = '';
      }}
    >
      <mesh ref={mesh} geometry={geo} castShadow>
        <meshStandardMaterial color={wire.color} roughness={0.42} emissive={wire.color} emissiveIntensity={selected ? 0.55 : 0.04} />
      </mesh>
      {plug(a)}
      {plug(b)}
    </group>
  );
});

export function Wires() {
  const wires = useStore((s) => s.wires);
  return (
    <group>
      {wires.map((w) => (
        <WireView key={w.id} wire={w} />
      ))}
    </group>
  );
}
