// Every part a student can put on the breadboard, built from primitives so the whole kit loads
// with no model downloads. Parts animate with springs: they drop into the holes, lift while
// dragged and press/turn when used.

import {Html} from '@react-three/drei';
import {invalidate, useFrame, type ThreeEvent} from '@react-three/fiber';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {BOARD, P} from '../board/layout';
import {LED_COLORS, PARTS, formatDht, legCentre, legOffset, pixelCount, type Part, type PartProps, type PartType} from '../circuit/parts';
import {Spring, prefersReducedMotion} from '../motion';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';
import {Glow} from './Glow';
import {dragTo, planePoint} from './drag';
import {ix} from './ix';
import {ldrTexture, resistorBands} from './textures';

const SOCKET_Y = 10.1;
const metal = {color: '#c9ced6', metalness: 0.85, roughness: 0.3} as const;

// ---------------------------------------------------------------------------------- shared bits

function Leg({x, z, top, bottom = -1.2, r = 0.26}: {x: number; z: number; top: number; bottom?: number; r?: number}) {
  const h = top - bottom;
  return (
    <mesh position={[x, bottom + h / 2, z]}>
      <cylinderGeometry args={[r, r, h, 6]} />
      <meshStandardMaterial {...metal} />
    </mesh>
  );
}

function Lead({from, to, r = 0.26}: {from: [number, number, number]; to: [number, number, number]; r?: number}) {
  const {pos, quat, len} = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return {pos: a.add(b).multiplyScalar(0.5), quat: q, len: d.length()};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...from, ...to]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 6]} />
      <meshStandardMaterial {...metal} />
    </mesh>
  );
}

const legsOf = (type: PartType) => PARTS[type].legs.map((l) => [l.dc * P, l.dr * P] as const);

// ---------------------------------------------------------------------------------- bodies

/** a 5 mm LED package (rim, body, dome and the die inside) standing on its base at `y` */
function LedShell({material, y = 0}: {material: THREE.Material; y?: number}) {
  return (
    <group position-y={y}>
      <mesh position-y={0.45} material={material}>
        <cylinderGeometry args={[2.9, 2.9, 0.9, 24]} />
      </mesh>
      <mesh position-y={3.05} material={material}>
        <cylinderGeometry args={[2.5, 2.5, 4.4, 24]} />
      </mesh>
      <mesh position-y={5.25} material={material}>
        <sphereGeometry args={[2.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh position-y={1.85}>
        <boxGeometry args={[0.8, 1.2, 0.8]} />
        <meshStandardMaterial color="#5c5f66" />
      </mesh>
    </group>
  );
}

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
    mat.opacity = 0.78 + b * 0.2;
    if (glow.current) {
      glow.current.material.opacity = Math.min(1, b * 1.1);
      glow.current.visible = b > 0.01;
      glow.current.scale.setScalar(8 + b * 16);
    }
    if (Math.abs(cur.current - target) > 0.003 || hot) state.invalidate();
  });
  return (
    <group>
      <Leg x={0} z={0} top={3.2} />
      <Leg x={P} z={0} top={3.2} bottom={-1.2} />
      <group position={[P / 2, 0, 0]}>
        <LedShell material={mat} y={3.15} />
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

function Resistor({props}: {props: PartProps}) {
  const bands = resistorBands(props.ohms ?? 220);
  const L = 4 * P;
  const y = 2.4;
  return (
    <group>
      <Lead from={[0, -1.2, 0]} to={[0, y, 0]} />
      <Lead from={[L, -1.2, 0]} to={[L, y, 0]} />
      <Lead from={[0, y, 0]} to={[L, y, 0]} />
      <group position={[L / 2, y, 0]} rotation-z={Math.PI / 2}>
        <mesh>
          <capsuleGeometry args={[1.15, 4.2, 6, 16]} />
          <meshStandardMaterial color="#e6cfa2" roughness={0.6} />
        </mesh>
        {bands.map((c, i) => (
          <mesh key={i} position-y={-1.9 + i * 1.1 + (i === 3 ? 0.5 : 0)}>
            <cylinderGeometry args={[1.2, 1.2, 0.5, 16]} />
            <meshStandardMaterial color={c} roughness={0.5} metalness={i === 3 ? 0.6 : 0} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Button({id}: {id?: string}) {
  const pressed = useStore((s) => (id ? s.pressed.has(id) : false));
  const cap = useRef<THREE.Group>(null);
  const spring = useRef(new Spring(0, 0, 'snappy'));
  useFrame((state, dt) => {
    spring.current.target = pressed ? -0.9 : 0;
    const y = spring.current.step(dt);
    if (cap.current) cap.current.position.y = y;
    if (!spring.current.settled) state.invalidate();
  });
  const press = (e: ThreeEvent<PointerEvent>) => {
    if (!id) return;
    e.stopPropagation();
    useStore.setState((s) => ({pressed: new Set(s.pressed).add(id)}));
    // let go on a cancelled touch or a lost window too, or the switch would stay held
    const up = () => {
      useStore.setState((s) => {
        const next = new Set(s.pressed);
        next.delete(id);
        return {pressed: next};
      });
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', up);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', up);
  };
  // A standard 6x6 mm tactile switch: black body on little feet, a steel cover plate clipped down
  // the two sides without legs, a round 3.5 mm plunger, and flat legs that leave the front and
  // back faces and bend down into the holes either side of the breadboard's middle gap.
  const cz = 1.5 * P;
  return (
    <group>
      {legsOf('button').map(([x, z], i) => {
        const out = z < cz ? -1 : 1;
        const edge = cz + out * 3;
        return (
          <group key={i}>
            <mesh position={[x, 0.75, (edge - out * 0.5 + z) / 2]}>
              <boxGeometry args={[0.9, 0.3, Math.abs(z - edge) + 0.5]} />
              <meshStandardMaterial {...metal} />
            </mesh>
            <mesh position={[x, 0.45, z]}>
              <boxGeometry args={[0.9, 0.9, 0.3]} />
              <meshStandardMaterial {...metal} />
            </mesh>
            <mesh position={[x, -0.6, z]}>
              <boxGeometry args={[0.5, 1.2, 0.3]} />
              <meshStandardMaterial {...metal} />
            </mesh>
          </group>
        );
      })}
      <group position={[P, 0, cz]}>
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * 2.6, 0.2, sz * 2.6]}>
              <boxGeometry args={[0.8, 0.4, 0.8]} />
              <meshStandardMaterial color="#1f2023" roughness={0.65} />
            </mesh>
          )),
        )}
        <mesh position-y={2}>
          <boxGeometry args={[6, 3.2, 6]} />
          <meshStandardMaterial color="#1f2023" roughness={0.65} />
        </mesh>
        <mesh position-y={3.7}>
          <boxGeometry args={[6.1, 0.2, 6.1]} />
          <meshStandardMaterial {...metal} />
        </mesh>
        {[-1, 1].map((sx) => (
          <mesh key={sx} position={[sx * 3.1, 2.6, 0]}>
            <boxGeometry args={[0.2, 2.2, 3.4]} />
            <meshStandardMaterial {...metal} />
          </mesh>
        ))}
        <group
          ref={cap}
          onPointerDown={press}
          onPointerOver={() => (document.body.style.cursor = 'pointer')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <mesh position-y={4.6}>
            <cylinderGeometry args={[1.75, 1.75, 1.6, 28]} />
            {/* a cyan tint while held, so the press reads from across the board */}
            <meshStandardMaterial color="#17181b" roughness={0.5} emissive="#219cbc" emissiveIntensity={pressed ? 0.6 : 0} />
          </mesh>
          {/* the plunger is small, so give fingers a slightly bigger invisible target around it,
              leaving the rest of the top plate free for grabbing the part */}
          <mesh position-y={4.6}>
            <cylinderGeometry args={[2.1, 2.1, 2.2, 16]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function Pot({id, props}: {id?: string; props: PartProps}) {
  const knob = useRef<THREE.Group>(null);
  const angle = useRef(new Spring(0, 0, 'snappy'));
  const pos = props.pos ?? 0.5;
  useFrame((state, dt) => {
    angle.current.target = (pos - 0.5) * Math.PI * 1.5;
    const a = angle.current.step(dt);
    if (knob.current) knob.current.rotation.y = -a;
    if (!angle.current.settled) state.invalidate();
  });
  const grab = (e: ThreeEvent<PointerEvent>) => {
    if (!id) return;
    e.stopPropagation();
    const start = {x: e.clientX, y: e.clientY, pos};
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - start.x - (ev.clientY - start.y)) / 160;
      actions.setProps(id, {pos: Math.min(1, Math.max(0, start.pos + d))}, false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const wheel = (e: ThreeEvent<WheelEvent>) => {
    if (!id) return;
    e.stopPropagation();
    actions.setProps(id, {pos: Math.min(1, Math.max(0, pos - Math.sign(e.deltaY) * 0.04))}, false);
  };
  return (
    <group>
      {legsOf('pot').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={1} r={0.4} />
      ))}
      <group position={[P, 0, -1.2]}>
        <mesh position-y={3}>
          <boxGeometry args={[9.6, 5, 9.6]} />
          <meshStandardMaterial color="#2357c9" roughness={0.45} />
        </mesh>
        <group ref={knob} position-y={5.5}>
          <mesh
            position-y={1.2}
            onPointerDown={grab}
            onWheel={wheel}
            onPointerOver={() => (document.body.style.cursor = 'ew-resize')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <cylinderGeometry args={[3.6, 3.8, 2.4, 32]} />
            <meshStandardMaterial color="#f4f1ea" roughness={0.5} />
          </mesh>
          <mesh position-y={2.45}>
            <boxGeometry args={[5.8, 0.15, 0.8]} />
            <meshStandardMaterial color="#5b5f66" />
          </mesh>
          <mesh position={[0, 2.46, -2.7]}>
            <boxGeometry args={[0.6, 0.15, 1.4]} />
            <meshStandardMaterial color="#219cbc" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function Buzzer({id}: {id?: string}) {
  const body = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!id || !body.current) return;
    const f = out.buzzers[id] ?? 0;
    const t = state.clock.elapsedTime;
    body.current.position.y = f ? Math.sin(t * 90) * 0.06 : 0;
    if (rings.current) {
      rings.current.visible = f > 0;
      rings.current.children.forEach((r, i) => {
        const k = ((t * 1.4 + i / 3) % 1 + 1) % 1;
        r.scale.setScalar(1 + k * 2.2);
        ((r as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
      });
    }
    if (f) state.invalidate();
  });
  return (
    <group>
      <Leg x={0} z={0} top={1} />
      <Leg x={3 * P} z={0} top={1} />
      <group position={[1.5 * P, 0, 0]}>
        <group ref={body}>
          <mesh position-y={5}>
            <cylinderGeometry args={[6, 6, 8, 40]} />
            <meshStandardMaterial color="#17181b" roughness={0.55} />
          </mesh>
          <mesh position-y={9.02} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.9, 1.6, 24]} />
            <meshStandardMaterial color="#000" />
          </mesh>
        </group>
        <group ref={rings} position-y={9.2} visible={false}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation-x={-Math.PI / 2} raycast={() => null}>
              <ringGeometry args={[4, 4.5, 40]} />
              <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

function Ldr({id, props}: {id?: string; props: PartProps}) {
  return (
    <group>
      <Lead from={[0, -1.2, 0]} to={[P - 1, 5, 0]} />
      <Lead from={[2 * P, -1.2, 0]} to={[P + 1, 5, 0]} />
      <group position={[P, 5.6, 0]}>
        <mesh>
          <cylinderGeometry args={[2.7, 2.7, 1.6, 28]} />
          <meshStandardMaterial attach="material-0" color="#d8d2c6" />
          <meshStandardMaterial attach="material-1" map={ldrTexture()} />
          <meshStandardMaterial attach="material-2" color="#cfc8ba" />
        </mesh>
      </group>
      {id && (
        <Reading id={id} position={[P, 12, 0]} title="Change the light level">
          ☀ {Math.round((props.light ?? 0.5) * 100)}%
        </Reading>
      )}
    </group>
  );
}

function Pir({id, props}: {id?: string; props: PartProps}) {
  return (
    <group>
      {legsOf('pir').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={4} r={0.32} />
      ))}
      <group position={[P, 16, 0]}>
        <mesh>
          <boxGeometry args={[32, 24, 1.6]} />
          <meshStandardMaterial color="#1f6b3a" roughness={0.5} />
        </mesh>
        <mesh position-z={0.8} rotation-x={Math.PI / 2}>
          <sphereGeometry args={[11.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#f7f7f4" roughness={0.65} flatShading transparent opacity={0.96} />
        </mesh>
      </group>
      {id && (
        <SensorChip position={[P, 34, 0]}>
          <button className={props.motion ? 'chip-on' : ''} onClick={() => actions.setProps(id, {motion: !props.motion}, false)}>
            {props.motion ? '👋 Moving' : '🫥 Still'}
          </button>
        </SensorChip>
      )}
    </group>
  );
}

const irEmitter = new THREE.MeshStandardMaterial({color: '#dfe8f3', transparent: true, opacity: 0.78, roughness: 0.12});
const irReceiver = new THREE.MeshStandardMaterial({color: '#202024', transparent: true, opacity: 0.95, roughness: 0.2});

function IrSensor({id, props}: {id?: string; props: PartProps}) {
  const power = useRef<THREE.MeshStandardMaterial>(null);
  const seen = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    if (!id || !power.current || !seen.current) return;
    const on = out.result?.irPowered.has(id) ?? false;
    power.current.emissiveIntensity = on ? 2.2 : 0;
    seen.current.emissiveIntensity = on && props.near ? 2.2 : 0;
  });
  return (
    <group>
      {legsOf('ir').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={4} r={0.32} />
      ))}
      <group position={[P, 19.5, 0]}>
        <mesh>
          <boxGeometry args={[14, 31, 1.6]} />
          <meshStandardMaterial color="#1d5fbf" roughness={0.45} />
        </mesh>
        {/* the IR LED (clear) and its receiver (dark) are 5 mm LEDs looking up, away from the header */}
        {(
          [
            [-3.4, irEmitter],
            [3.4, irReceiver],
          ] as const
        ).map(([x, m]) => (
          <group key={x} position-x={x}>
            <Leg x={-0.9} z={0} top={17.3} bottom={15.5} r={0.26} />
            <Leg x={0.9} z={0} top={17.3} bottom={15.5} r={0.26} />
            <LedShell material={m} y={17.2} />
          </group>
        ))}
        {/* range trimmer */}
        <mesh position={[0, 3, 2.6]}>
          <boxGeometry args={[6.5, 6.5, 3.6]} />
          <meshStandardMaterial color="#3d8bfd" roughness={0.5} />
        </mesh>
        <mesh position={[-3.5, -9, 1]}>
          <boxGeometry args={[1.8, 1, 0.6]} />
          <meshStandardMaterial ref={power} color="#5a1b18" emissive="#ff3b30" emissiveIntensity={0} />
        </mesh>
        <mesh position={[3.5, -9, 1]}>
          <boxGeometry args={[1.8, 1, 0.6]} />
          <meshStandardMaterial ref={seen} color="#173d22" emissive="#30d158" emissiveIntensity={0} />
        </mesh>
      </group>
      {id && (
        <SensorChip position={[P, 53, 0]}>
          <button className={props.near ? 'chip-on' : ''} onClick={() => actions.setProps(id, {near: !props.near}, false)} title="Put something in front of the sensor">
            {props.near ? '✋ Object' : '◯ Clear'}
          </button>
        </SensorChip>
      )}
    </group>
  );
}

function Ultrasonic({id, props}: {id?: string; props: PartProps}) {
  const waves = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!waves.current || !id) return;
    const echo = out.result?.echoUs.some((v) => v > 0) ?? false;
    waves.current.visible = echo;
    if (!echo) return;
    const t = state.clock.elapsedTime;
    waves.current.children.forEach((w, i) => {
      const k = ((t * 0.9 + i / 3) % 1 + 1) % 1;
      w.position.z = 8 + k * 30;
      w.scale.setScalar(1 + k * 1.5);
      ((w as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.5;
    });
    state.invalidate();
  });
  return (
    <group>
      {legsOf('ultrasonic').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={4} r={0.32} />
      ))}
      <group position={[1.5 * P, 14, 0]}>
        <mesh>
          <boxGeometry args={[45, 20, 1.6]} />
          <meshStandardMaterial color="#1d5fbf" roughness={0.45} />
        </mesh>
        {[-13, 13].map((x) => (
          <group key={x} position={[x, 0, 6.8]} rotation-x={Math.PI / 2}>
            <mesh>
              <cylinderGeometry args={[8, 8, 12, 36, 1, true]} />
              <meshStandardMaterial {...metal} side={THREE.DoubleSide} />
            </mesh>
            <mesh position-y={5.9}>
              <circleGeometry args={[7.8, 36]} />
              <meshStandardMaterial color="#2a2c30" roughness={0.9} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 6, 1.6]}>
          <boxGeometry args={[9, 3.4, 1.6]} />
          <meshStandardMaterial {...metal} />
        </mesh>
        <group ref={waves} visible={false}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} position={[13, 0, 8]} raycast={() => null}>
              <ringGeometry args={[6, 6.6, 40, 1, Math.PI * 0.15, Math.PI * 0.7]} />
              <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          ))}
        </group>
      </group>
      {id && (
        <Reading id={id} position={[1.5 * P, 29, 0]} title="Change the distance">
          {Math.round(props.cm ?? 30)} cm
        </Reading>
      )}
    </group>
  );
}

function Servo({id}: {id?: string}) {
  const horn = useRef<THREE.Group>(null);
  const ang = useRef(0);
  useFrame((state, dt) => {
    if (!id || !horn.current) return;
    const target = out.servos[id];
    if (target == null) return;
    // SG90 speed: about 0.1 s per 60°
    const max = (600 * Math.PI) / 180;
    const goal = (target * Math.PI) / 180;
    const d = goal - ang.current;
    ang.current += Math.sign(d) * Math.min(Math.abs(d), max * dt);
    horn.current.rotation.y = ang.current - Math.PI / 2;
    if (Math.abs(d) > 0.001) state.invalidate();
  });
  const cable = useMemo(() => {
    const colors = ['#6b3f22', '#e03131', '#f08c00'];
    return colors.map((c, i) => {
      const x = i * P;
      const curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(x, 12, 0),
        new THREE.Vector3(x, 22, 2),
        new THREE.Vector3(P + (i - 1) * 1, 4, 14),
        new THREE.Vector3(P + (i - 1) * 1.1 + 12, -4, 21),
      );
      return {c, geo: new THREE.TubeGeometry(curve, 28, 0.5, 6)};
    });
  }, []);
  return (
    <group>
      {legsOf('servo').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={1} r={0.32} />
      ))}
      <mesh position={[P, 6, 0]}>
        <boxGeometry args={[7.9, 11, 2.6]} />
        <meshStandardMaterial color="#1a1b1e" roughness={0.6} />
      </mesh>
      {cable.map(({c, geo}) => (
        <mesh key={c} geometry={geo}>
          <meshStandardMaterial color={c} roughness={0.55} />
        </mesh>
      ))}
      {/* body sits on the table in front of the board */}
      <group position={[P + 24, -SOCKET_Y, 27]}>
        <mesh position-y={11.4} castShadow>
          <boxGeometry args={[23, 22.7, 12.4]} />
          <meshStandardMaterial color="#2f7dff" transparent opacity={0.88} roughness={0.35} />
        </mesh>
        <mesh position-y={16}>
          <boxGeometry args={[32.5, 2.5, 12.4]} />
          <meshStandardMaterial color="#2f7dff" transparent opacity={0.9} roughness={0.35} />
        </mesh>
        <mesh position={[-5.5, 24, 0]}>
          <cylinderGeometry args={[2.4, 2.4, 2.8, 20]} />
          <meshStandardMaterial color="#e9ecf1" />
        </mesh>
        <group ref={horn} position={[-5.5, 26, 0]} rotation-y={-Math.PI / 2}>
          <mesh position={[7, 0, 0]}>
            <boxGeometry args={[18, 1.4, 4]} />
            <meshStandardMaterial color="#f5f6f8" roughness={0.5} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[3, 3, 1.6, 20]} />
            <meshStandardMaterial color="#f5f6f8" roughness={0.5} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

const PIXEL_OFF = '#f4f4f0';
const PCB = '#1c1d20';
const STRIP_PITCH = 7;
// the strip lies on the table just past the board's front edge, centred on the board
const STRIP_Z = BOARD.d / 2 + 9;

type Place = {x: number; z: number; rot: number};

/** where each pixel sits; the strip's spots are board-aligned, relative to the part's first leg */
function pixelSpots(n: number, place: Place): [number, number, number][] {
  if (n === 1) return [[P, 10, 1.4]];
  if (n === 8) return Array.from({length: 8}, (_, i) => [P + (i - 3.5) * 6.35, 9.5, 1.4]);
  if (n === 30) return Array.from({length: 30}, (_, i) => [-place.x + (i - 14.5) * STRIP_PITCH, -SOCKET_Y + 1.4, STRIP_Z - place.z]);
  const r = ringRadius(n);
  // pixel 0 at the top, then clockwise, as printed on the rings
  return Array.from({length: n}, (_, i) => {
    const a = Math.PI / 2 - (i * 2 * Math.PI) / n;
    return [P + r * Math.cos(a), 11 + r + r * Math.sin(a), 1.4];
  });
}

const ringRadius = (n: number) => (n === 12 ? 15.5 : 19);

function PixelBoard({n}: {n: number}) {
  if (n === 1)
    return (
      <mesh position={[P, 10, 0]}>
        <boxGeometry args={[12, 12, 1.6]} />
        <meshStandardMaterial color={PCB} roughness={0.55} />
      </mesh>
    );
  if (n === 8)
    return (
      <mesh position={[P, 9.5, 0]}>
        <boxGeometry args={[51, 11, 1.6]} />
        <meshStandardMaterial color={PCB} roughness={0.55} />
      </mesh>
    );
  const r = ringRadius(n);
  return (
    <group>
      <mesh position={[P, 11 + r, 0]} scale={[1, 1, 0.23]}>
        <torusGeometry args={[r, 3.6, 8, 64]} />
        <meshStandardMaterial color={PCB} roughness={0.55} />
      </mesh>
      {/* the tab the header pins are soldered to */}
      <mesh position={[P, 6.5, 0]}>
        <boxGeometry args={[9, 5, 1.6]} />
        <meshStandardMaterial color={PCB} roughness={0.55} />
      </mesh>
    </group>
  );
}

function PixelStrip({place}: {place: Place}) {
  const len = 30 * STRIP_PITCH;
  const start = new THREE.Vector3(-place.x - len / 2, -SOCKET_Y + 1, STRIP_Z - place.z);
  const cable = useMemo(
    () =>
      ['#e03131', '#f2f2f2', '#1c1c1e'].map((c, i) => {
        const [dx, dz] = legOffset(PARTS.neopixel.legs[i], place.rot);
        const curve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(dx, 4, dz),
          new THREE.Vector3(dx, 16, dz),
          new THREE.Vector3(start.x - 10, 6, start.z - 3 + i * 1.5),
          new THREE.Vector3(start.x + 1, start.y, start.z - 2 + i * 2),
        );
        return {c, geo: new THREE.TubeGeometry(curve, 40, 0.5, 6)};
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [place.x, place.z, place.rot],
  );
  useEffect(() => () => cable.forEach(({geo}) => geo.dispose()), [cable]);
  return (
    <group>
      <mesh position={[-place.x, -SOCKET_Y + 0.5, STRIP_Z - place.z]} castShadow>
        <boxGeometry args={[len + 4, 1, 10]} />
        <meshStandardMaterial color={PCB} roughness={0.55} />
      </mesh>
      {cable.map(({c, geo}) => (
        <mesh key={c} geometry={geo}>
          <meshStandardMaterial color={c} roughness={0.55} />
        </mesh>
      ))}
    </group>
  );
}

const NO_PLACE: Place = {x: 0, z: 0, rot: 0};

function NeoPixel({id, props, place = NO_PLACE}: {id?: string; props: PartProps; place?: Place}) {
  const n = pixelCount(props);
  const flat = n === 30;
  const spots = useMemo(() => pixelSpots(n, place), [n, place.x, place.z]); // eslint-disable-line react-hooks/exhaustive-deps
  const mats = useMemo(() => Array.from({length: n}, () => new THREE.MeshStandardMaterial({color: PIXEL_OFF, emissive: '#000000', emissiveIntensity: 1.4, roughness: 0.3})), [n]);
  const glows = useRef<(THREE.Sprite | null)[]>([]);
  const seen = useRef(-1);
  useEffect(() => {
    seen.current = -1; // a new size needs its colours applied even if nothing new was written
    return () => mats.forEach((m) => m.dispose());
  }, [mats]);
  useFrame(() => {
    if (!id || seen.current === out.pixelsVersion) return;
    seen.current = out.pixelsVersion;
    const rgb = out.pixels[id];
    mats.forEach((m, i) => {
      const [r, g, b] = rgb && rgb.length > i * 3 ? [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]] : [0, 0, 0];
      m.emissive.setRGB(r, g, b);
      const lum = Math.max(r, g, b);
      // a lit pixel's white package would otherwise wash its colour out to pastel
      m.color.set(PIXEL_OFF).multiplyScalar(1 - 0.9 * Math.min(1, lum * 3));
      const glow = glows.current[i];
      if (glow) {
        glow.visible = lum > 0.01;
        glow.material.color.setRGB(r, g, b).multiplyScalar(1 / Math.max(lum, 0.05));
        glow.material.opacity = Math.min(1, lum * 1.2);
        glow.scale.setScalar((flat ? 4 : 5) + lum * (flat ? 6 : 8));
      }
    });
  });
  const pixels = spots.map((pos, i) => (
    <group key={`${n}-${i}`} position={pos}>
      <mesh material={mats[i]}>
        <boxGeometry args={flat ? [5, 1.2, 5] : [5, 5, 1.2]} />
      </mesh>
      {id && <Glow ref={(g) => void (glows.current[i] = g)} position={flat ? [0, 2, 0] : [0, 0, 1.5]} color="#ffffff" size={8} opacity={0} />}
    </group>
  ));
  return (
    <group>
      {legsOf('neopixel').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={flat ? 4 : 5} r={0.32} />
      ))}
      {flat ? (
        // undo the part's rotation so the strip and its pixels line up with the board
        <group rotation-y={(place.rot * Math.PI) / 2}>
          <PixelStrip place={place} />
          {pixels}
        </group>
      ) : (
        <>
          <PixelBoard n={n} />
          {pixels}
        </>
      )}
    </group>
  );
}

function Dht({id, props}: {id?: string; props: PartProps}) {
  const model = props.dhtModel ?? 'dht11';
  const shell = model === 'dht11' ? '#2f86d6' : '#f2f2ee';
  const slot = model === 'dht11' ? '#1a5c9e' : '#c9c9c2';
  const [w, h] = model === 'dht11' ? [12, 15.5] : [15, 20];
  const t = props.tempC ?? 24;
  const hum = props.humidity ?? 55;
  return (
    <group>
      {legsOf('dht').map(([x, z], i) => (
        <Leg key={i} x={x} z={z} top={4} r={0.32} />
      ))}
      <group position={[P, 4 + h / 2, 0]}>
        <mesh>
          <boxGeometry args={[w, h, 5.5]} />
          <meshStandardMaterial color={shell} roughness={0.55} />
        </mesh>
        {Array.from({length: model === 'dht11' ? 5 : 6}, (_, i) => (
          <mesh key={i} position={[0, h / 2 - 2.6 - i * 2.4, 2.8]}>
            <boxGeometry args={[w - 3, 1, 0.3]} />
            <meshStandardMaterial color={slot} roughness={0.8} />
          </mesh>
        ))}
      </group>
      {id && (
        <Reading id={id} position={[P, 8 + h + 6, 0]} title="Change temperature and humidity">
          🌡 {formatDht(props, t)}°C · 💧 {formatDht(props, hum)}%
        </Reading>
      )}
    </group>
  );
}

export function PartBody({type, props, id, ghost, place}: {type: PartType; props: PartProps; id?: string; ghost?: boolean; place?: Place}) {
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
      return <Pot id={id} props={props} />;
    case 'buzzer':
      return <Buzzer id={id} />;
    case 'ldr':
      return <Ldr id={id} props={props} />;
    case 'pir':
      return <Pir id={id} props={props} />;
    case 'ultrasonic':
      return <Ultrasonic id={id} props={props} />;
    case 'servo':
      return <Servo id={id} />;
    case 'neopixel':
      return <NeoPixel id={id} props={props} place={place} />;
    case 'dht':
      return <Dht id={id} props={props} />;
    case 'ir':
      return <IrSensor id={id} props={props} />;
  }
}

/** a sensor's value over it; tapping selects the part, whose settings panel holds the sliders */
function Reading({id, position, title, children}: {id: string; position: [number, number, number]; title: string; children: React.ReactNode}) {
  return (
    <SensorChip position={position}>
      <button className="chip-reading" title={title} onClick={() => useStore.setState({selection: {kind: 'part', id}, wiringFrom: null})}>
        {children}
      </button>
    </SensorChip>
  );
}

function SensorChip({position, children}: {position: [number, number, number]; children: React.ReactNode}) {
  // Html's own fallback, the canvas's parent, isn't in the page yet for parts restored at startup,
  // so their labels never showed; the stage is, and shares the canvas's top-left corner
  const portal = useMemo(() => ({current: document.querySelector<HTMLElement>('.stage')}), []);
  return (
    <Html position={position} center zIndexRange={[20, 0]} className="sensor-chip-wrap" portal={portal as React.RefObject<HTMLElement>}>
      <div className="sensor-chip" onPointerDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </Html>
  );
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

/** fade a part's meshes to see the holes behind it; k = 1 restores each material as it was */
function fadeMeshes(root: THREE.Object3D, k: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
      const base = (m.userData.fadeBase ??= {opacity: m.opacity, transparent: m.transparent});
      const transparent = base.transparent || k < 0.999;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.opacity = base.opacity * k;
    }
  });
}

export const PlacedPart = memo(function PlacedPart({part}: {part: Part}) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const selected = useStore((s) => s.selection?.kind === 'part' && s.selection.id === part.id);
  // while drawing a wire, placing a part or probing, the pointer is after holes: let it through tall parts
  const passThrough = useStore((s) => !!(s.wiringFrom || s.placing || s.meter));
  const fade = useRef(1);
  const springs = useRef({
    x: new Spring(part.x, part.x, 'snappy'),
    z: new Spring(part.z, part.z, 'snappy'),
    y: new Spring(prefersReducedMotion() ? 0 : 22, 0, 'pop'),
  });
  const [hover, setHover] = useState(false);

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
      // a press that doesn't move is a click to select: keep the part still until it's really dragged
      s.y.target = d.moved ? 7 : 0;
    } else {
      s.x.target = part.x;
      s.z.target = part.z;
      // no hover lift: moving the part under the pointer made it bounce in and out of hover
      s.y.target = 0;
    }
    g.position.set(s.x.step(dt), SOCKET_Y + s.y.step(dt), s.z.step(dt));
    if (halo.current) {
      const m = halo.current.material as THREE.MeshBasicMaterial;
      const dragging = d?.moved ? d : null;
      const want = dragging ? (dragging.ok ? 0.55 : 0.6) : selected ? 0.45 : hover && !passThrough ? 0.25 : 0;
      m.opacity = THREE.MathUtils.damp(m.opacity, want, 18, dt);
      m.color.set(dragging && !dragging.ok ? '#ff453a' : '#219cbc');
      halo.current.position.y = -s.y.x + 0.05;
      halo.current.visible = m.opacity > 0.01;
      if (Math.abs(m.opacity - want) > 0.005) state.invalidate();
    }
    const fadeTo = passThrough ? 0.35 : 1;
    if (body.current && Math.abs(fade.current - fadeTo) > 0.002) {
      fade.current = Math.abs(fade.current - fadeTo) < 0.01 ? fadeTo : THREE.MathUtils.damp(fade.current, fadeTo, 14, dt);
      fadeMeshes(body.current, fade.current);
      state.invalidate();
    }
    if (!(s.x.settled && s.y.settled && s.z.settled)) state.invalidate();
  });

  const fp = footprint(part.type, part.rot);
  const down = (e: ThreeEvent<PointerEvent>) => {
    // with the multimeter out, the tap is for the hole under the pointer, not the part
    if (e.button !== 0 || passThrough) return;
    e.stopPropagation();
    useStore.setState({selection: {kind: 'part', id: part.id}, wiringFrom: null});
    // measure the grab on the work plane, the same plane the drag follows, so the part doesn't jump
    const pt = planePoint(e.ray) ?? e.point;
    ix.drag = {id: part.id, offX: part.x - pt.x, offZ: part.z - pt.z, x: part.x, z: part.z, ok: true, moved: false, startX: e.clientX, startZ: e.clientY};
  };

  return (
    <group
      ref={group}
      onPointerDown={down}
      onPointerMove={(e) => {
        if (ix.drag?.id !== part.id) return;
        const pt = planePoint(e.ray);
        if (pt) dragTo(pt.x, pt.z, e.clientX, e.clientY);
        invalidate();
      }}
      // the release is part of selecting this part; left to fall through, the board behind would deselect it
      onClick={(e) => !passThrough && e.stopPropagation()}
      onPointerOver={(e) => {
        if (passThrough) return;
        e.stopPropagation();
        ix.overInteractive = true;
        setHover(true);
        document.body.style.cursor = document.body.style.cursor || 'grab';
      }}
      onPointerOut={(e) => {
        // crossing from one piece of the part to another is not leaving it
        let o: THREE.Object3D | null = e.intersections[0]?.object ?? null;
        while (o && o !== group.current) o = o.parent;
        if (o && !passThrough) return;
        ix.overInteractive = false;
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      {/* bigger than the part, so it must never take the pointer from the free holes around it */}
      <mesh ref={halo} position={[fp.c[0], 0.05, fp.c[1]]} rotation-x={-Math.PI / 2} visible={false} raycast={() => null}>
        <planeGeometry args={[fp.w, fp.d]} />
        <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={body} rotation-y={(-part.rot * Math.PI) / 2}>
        <PartBody type={part.type} props={part.props} id={part.id} place={part} />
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
    </group>
  );
}
