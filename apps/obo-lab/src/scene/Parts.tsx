// Every part a student can put on the breadboard, built from primitives so the whole kit loads
// with no model downloads. Parts animate with springs: they drop into the holes, lift while
// dragged and press/turn when used.

import {Html} from '@react-three/drei';
import {useFrame, type ThreeEvent} from '@react-three/fiber';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {P} from '../board/layout';
import {LED_COLORS, PARTS, legCentre, type Part, type PartProps, type PartType} from '../circuit/parts';
import {Spring, prefersReducedMotion} from '../motion';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';
import {Glow} from './Glow';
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
        <mesh position-y={3.6} material={mat}>
          <cylinderGeometry args={[2.9, 2.9, 0.9, 24]} />
        </mesh>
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
        <SensorChip position={[P, 14, 0]}>
          <span aria-hidden>☀</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={props.light ?? 0.5}
            aria-label="Light level"
            onChange={(e) => actions.setProps(id, {light: +e.target.value}, false)}
          />
        </SensorChip>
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
        <SensorChip position={[1.5 * P, 30, 0]}>
          <span>{Math.round(props.cm ?? 30)} cm</span>
          <input
            type="range"
            min={2}
            max={200}
            step={1}
            value={props.cm ?? 30}
            aria-label="Distance to object (cm)"
            onChange={(e) => actions.setProps(id, {cm: +e.target.value}, false)}
          />
        </SensorChip>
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
  }
}

function SensorChip({position, children}: {position: [number, number, number]; children: React.ReactNode}) {
  return (
    <Html position={position} center zIndexRange={[20, 0]} className="sensor-chip-wrap">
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

  const fp = footprint(part.type, part.rot);
  const down = (e: ThreeEvent<PointerEvent>) => {
    // with the multimeter out, the tap is for the hole under the pointer, not the part
    if (e.button !== 0 || useStore.getState().meter) return;
    e.stopPropagation();
    useStore.setState({selection: {kind: 'part', id: part.id}, wiringFrom: null});
    const pt = e.point;
    ix.drag = {id: part.id, offX: part.x - pt.x, offZ: part.z - pt.z, x: part.x, z: part.z, ok: true, moved: false, startX: e.clientX, startZ: e.clientY};
  };

  return (
    <group
      ref={group}
      onPointerDown={down}
      onPointerOver={(e) => {
        if (useStore.getState().meter) return;
        e.stopPropagation();
        ix.overInteractive = true;
        setHover(true);
        document.body.style.cursor = document.body.style.cursor || 'grab';
      }}
      onPointerOut={() => {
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
    </group>
  );
}
