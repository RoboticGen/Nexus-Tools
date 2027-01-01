// Jumper wires: a Dupont plug on each end and a soft arched cable between them. New wires draw
// themselves in from end to end.

import {useFrame, type ThreeEvent} from '@react-three/fiber';
import {memo, useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';

import {PLUG_H, RADIUS, layWires} from './wireRoute';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {prefersReducedMotion} from '../motion';
import {occupancy, useStore} from '../store';
import {ix} from './ix';

import type {Wire} from '../circuit/solve';

const RADIAL = 10;
/** enough tube rings for a smooth bend: about one every 1.2 mm of cable */
const ringsFor = (c: THREE.Curve<THREE.Vector3>) => Math.min(240, Math.max(48, Math.ceil(c.getLength() / 1.2)));

const WireView = memo(function WireView({wire, curve}: {wire: Wire; curve: THREE.Curve<THREE.Vector3>}) {
  const selected = useStore((s) => s.selection?.kind === 'wire' && s.selection.id === wire.id);
  const a = SOCKET_BY_ID.get(wire.a)!;
  const b = SOCKET_BY_ID.get(wire.b)!;
  const rings = useMemo(() => ringsFor(curve), [curve]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, rings, RADIUS, RADIAL), [curve, rings]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mesh = useRef<THREE.Mesh>(null);
  const grow = useRef(prefersReducedMotion() ? 1 : 0);
  useFrame((state, dt) => {
    if (grow.current >= 1 || !mesh.current) return;
    grow.current = Math.min(1, grow.current + dt / 0.28);
    const k = 1 - Math.pow(1 - grow.current, 3);
    geo.setDrawRange(0, Math.ceil(rings * k) * RADIAL * 6);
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
  const parts = useStore((s) => s.parts);
  const boards = useStore((s) => s.boards); // moving a breadboard moves the holes its wires end in
  const curves = useMemo(() => layWires(parts, wires), [wires, parts, boards]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      {wires.map((w, i) => (
        <WireView key={w.id} wire={w} curve={curves[i]} />
      ))}
    </group>
  );
}
