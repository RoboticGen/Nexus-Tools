// Every part a student can put on the breadboard, built from primitives so the whole kit loads
// with no model downloads. Parts animate with springs: they drop into the holes, lift while
// dragged and press/turn when used.

import {useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {P} from '../board/layout';
import {LED_COLORS, PARTS, legCentre, type Part, type PartProps, type PartType} from '../circuit/parts';
import {Spring, prefersReducedMotion} from '../motion';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';
import {Glow} from './Glow';
import {ix} from './ix';
import {Lead, Leg, PolarityBadges, SOCKET_Y, legsOf} from './partKit';
import {Button, Buzzer, KnobModule, Ldr, PirModule, Resistor, ServoBody, ServoPlug, Ultrasonic} from './PartModels';

// ---------------------------------------------------------------------------------- bodies

/** a 5 mm LED's rim, with the flat that marks the cathode (−) side facing +x */
function ledRim() {
  const r = 2.9;
  const flat = 2.3;
  const a = Math.acos(flat / r);
  const s = new THREE.Shape();
  s.absarc(0, 0, r, a, Math.PI * 2 - a, false);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {depth: 0.9, bevelEnabled: false, curveSegments: 28});
  g.rotateX(-Math.PI / 2);
  return g;
}
const LED_RIM = ledRim();

function Led({id, props, ghost}: {id?: string; props: PartProps; ghost?: boolean}) {
  const color = LED_COLORS[props.color ?? 'red'].hex;
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({color, emissive: color, emissiveIntensity: 0.05, transparent: true, opacity: ghost ? 0.5 : 0.8, roughness: 0.15}),
    [color, ghost],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  const glow = useRef<THREE.Sprite>(null);
  const cur = useRef(0);
  useFrame((state, dt) => {
    if (!id) return;
    const target = out.leds[id] ?? 0;
    const hot = (out.result?.warnings ?? []).some((w) => w.key === `hot-${id}`);
    cur.current = THREE.MathUtils.damp(cur.current, target, 28, dt);
    const flicker = hot ? 0.75 + 0.25 * Math.sin(state.clock.elapsedTime * 47) : 1;
    const b = cur.current * flicker;
    mat.emissiveIntensity = 0.05 + b * 3.2;
    mat.opacity = (0.78 + b * 0.2) * (useStore.getState().wiringFrom ? 0.36 : 1);
    if (glow.current) {
      glow.current.material.opacity = Math.min(1, b * 1.1);
      glow.current.visible = b > 0.01;
      glow.current.scale.setScalar(8 + b * 16);
    }
    if (Math.abs(cur.current - target) > 0.003 || hot) state.invalidate();
  });
  return (
    <group>
      {/* anode (+): the long leg, with the kink real LEDs have; cathode (−): straight, short */}
      <Leg x={0} z={0} top={1.1} />
      <Lead from={[0, 1.1, 0]} to={[0.55, 1.8, 0]} />
      <Lead from={[0.55, 1.8, 0]} to={[0.1, 2.5, 0]} />
      <Leg x={0.1} z={0} top={3.2} bottom={2.5} />
      <Leg x={P} z={0} top={3.2} bottom={-1.2} />
      {!ghost && <PolarityBadges plus={0} minus={P} />}
      <group position={[P / 2, 0, 0]}>
        <mesh position-y={3.15} material={mat} geometry={LED_RIM} />
        <mesh position-y={6.2} material={mat}>
          <cylinderGeometry args={[2.5, 2.5, 4.4, 24]} />
        </mesh>
        <mesh position-y={8.4} material={mat}>
          <sphereGeometry args={[2.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh position-y={5}>
          <boxGeometry args={[0.8, 1.2, 0.8]} />
          <meshStandardMaterial color="#5c5f66" />
        </mesh>
        {!ghost && <Glow ref={glow} position={[0, 7, 0]} color={color} size={10} opacity={0} />}
      </group>
    </group>
  );
}

function RgbLed({id}: {id?: string}) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const glow = useRef<THREE.Sprite>(null);
  const cur = useRef(new THREE.Color(0, 0, 0));
  const tmp = useMemo(() => new THREE.Color(), []);
  useFrame((state, dt) => {
    if (!id || !mat.current) return;
    const [r, g, b] = out.rgb[id] ?? [0, 0, 0];
    tmp.setRGB(r, g, b);
    const k = 1 - Math.exp(-28 * dt);
    cur.current.lerp(tmp, k);
    const c = cur.current;
    mat.current.emissive.copy(c);
    mat.current.emissiveIntensity = 2.5;
    const lum = Math.max(c.r, c.g, c.b);
    if (glow.current) {
      glow.current.material.color.copy(c).multiplyScalar(1 / Math.max(lum, 0.05));
      glow.current.material.opacity = Math.min(1, lum * 1.1);
      glow.current.visible = lum > 0.01;
      glow.current.scale.setScalar(8 + lum * 16);
    }
    if (Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - b) > 0.01) state.invalidate();
  });
  return (
    <group>
      {legsOf('rgbled').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={3.2} />
      ))}
      <group position={[1.5 * P, 0, 0]}>
        <mesh position-y={3.6}>
          <cylinderGeometry args={[2.9, 2.9, 0.9, 24]} />
          <meshStandardMaterial color="#f4f4f6" transparent opacity={0.85} />
        </mesh>
        <mesh position-y={6.2}>
          <cylinderGeometry args={[2.5, 2.5, 4.4, 24]} />
          <meshStandardMaterial ref={mat} color="#f2f3f7" transparent opacity={0.88} roughness={0.2} />
        </mesh>
        <mesh position-y={8.4}>
          <sphereGeometry args={[2.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#f2f3f7" transparent opacity={0.88} roughness={0.2} />
        </mesh>
        {id && <Glow ref={glow} position={[0, 7, 0]} color="#ffffff" size={10} opacity={0} />}
      </group>
    </group>
  );
}

export function PartBody({type, props, id, ghost}: {type: PartType; props: PartProps; id?: string; ghost?: boolean}) {
  switch (type) {
    case 'led':
      return <Led id={id} props={props} ghost={ghost} />;
    case 'rgbled':
      return <RgbLed id={id} />;
    case 'resistor':
      return <Resistor props={props} />;
    case 'button':
      return <Button id={id} />;
    case 'pot':
      return <KnobModule id={id} props={props} />;
    case 'buzzer':
      return <Buzzer id={id} />;
    case 'ldr':
      return <Ldr />;
    case 'pir':
      return <PirModule id={id} props={props} />;
    case 'ultrasonic':
      return <Ultrasonic id={id} />;
    case 'servo':
      return <ServoPlug />;
  }
}

// ---------------------------------------------------------------------------------- placed part

function footprint(type: PartType, rot: number) {
  const legs = PARTS[type].legs;
  const xs = legs.map((l) => l.dc);
  const zs = legs.map((l) => l.dr);
  let w = (Math.max(...xs) - Math.min(...xs)) * P + 6;
  let d = (Math.max(...zs) - Math.min(...zs)) * P + 6;
  if (rot % 2) [w, d] = [d, w];
  return {w, d, c: legCentre(type, rot)};
}

export const PlacedPart = memo(function PlacedPart({part}: {part: Part}) {
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const selected = useStore((s) => s.selection?.kind === 'part' && s.selection.id === part.id);
  const springs = useRef({
    x: new Spring(part.x, part.x, 'snappy'),
    z: new Spring(part.z, part.z, 'snappy'),
    y: new Spring(prefersReducedMotion() ? 0 : 22, 0, 'pop'),
  });
  const [hover, setHover] = useState(false);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const s = springs.current;
    s.x.target = part.x;
    s.z.target = part.z;
  }, [part.x, part.z]);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    const s = springs.current;
    const d = ix.drag?.id === part.id ? ix.drag : null;
    if (d) {
      s.x.target = d.x;
      s.z.target = d.z;
      s.y.target = 7;
    } else {
      s.x.target = part.x;
      s.z.target = part.z;
      s.y.target = hover ? 0.8 : 0;
    }
    g.position.set(s.x.step(dt), SOCKET_Y + s.y.step(dt), s.z.step(dt));
    if (halo.current) {
      const m = halo.current.material as THREE.MeshBasicMaterial;
      const want = d ? (d.ok ? 0.55 : 0.6) : selected ? 0.45 : 0;
      m.opacity = THREE.MathUtils.damp(m.opacity, want, 18, dt);
      m.color.set(d && !d.ok ? '#ff453a' : '#219cbc');
      halo.current.position.y = -s.y.x + 0.05;
      halo.current.visible = m.opacity > 0.01;
      if (Math.abs(m.opacity - want) > 0.005) state.invalidate();
    }
    if (!(s.x.settled && s.y.settled && s.z.settled)) state.invalidate();
  });

  // while a wire is being drawn, parts turn see-through so the holes next to their legs show
  const wiring = useStore((s) => !!s.wiringFrom);
  useEffect(() => {
    group.current?.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      if (!mats || (o as THREE.Mesh).userData.keepOpaque) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        m.userData.solid ??= {opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite};
        const solid = m.userData.solid;
        m.transparent = wiring || solid.transparent;
        m.opacity = wiring ? Math.min(solid.opacity, 0.28) : solid.opacity;
        m.depthWrite = wiring ? false : solid.depthWrite;
        m.needsUpdate = true;
      }
    });
    invalidate();
  }, [wiring, invalidate]);

  const fp = footprint(part.type, part.rot);
  const down = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    useStore.setState({selection: {kind: 'part', id: part.id}, wiringFrom: null});
    const pt = e.point;
    ix.drag = {id: part.id, offX: part.x - pt.x, offZ: part.z - pt.z, x: part.x, z: part.z, ok: true, moved: false, startX: e.clientX, startZ: e.clientY};
  };

  return (
    <group
      ref={group}
      onPointerDown={down}
      // the table under the part deselects on click; this click belongs to the part
      onClick={(e) => e.stopPropagation()}
      onPointerOver={(e) => {
        e.stopPropagation();
        ix.overInteractive = true;
        setHover(true);
        if (useStore.getState().hoverPart !== part.id) useStore.setState({hoverPart: part.id});
        document.body.style.cursor = document.body.style.cursor || 'grab';
      }}
      onPointerOut={() => {
        ix.overInteractive = false;
        setHover(false);
        if (useStore.getState().hoverPart === part.id) useStore.setState({hoverPart: null});
        document.body.style.cursor = '';
      }}
    >
      <mesh ref={halo} position={[fp.c[0], 0.05, fp.c[1]]} rotation-x={-Math.PI / 2} visible={false}>
        <planeGeometry args={[fp.w, fp.d]} />
        <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} />
      </mesh>
      <group rotation-y={(-part.rot * Math.PI) / 2}>
        <PartBody type={part.type} props={part.props} id={part.id} />
      </group>
    </group>
  );
});

export function Parts() {
  const parts = useStore((s) => s.parts);
  return (
    <group>
      {parts.map((p) => (
        <PlacedPart key={p.id} part={p} />
      ))}
      {parts
        .filter((p) => p.type === 'servo')
        .map((p) => (
          <ServoBody key={`body-${p.id}`} part={p} />
        ))}
    </group>
  );
}
