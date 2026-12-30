// Pointer handling on the work plane: hovering holes (and lighting up everything on the same net,
// as Fritzing does), drawing wires, dragging parts and placing new ones from the tray.

import {QuadraticBezierLine} from '@react-three/drei';
import {useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';

import {PLANE_Y, dragTo, snapPart} from './drag';
import {ix} from './ix';
import {LegGuides} from './LegGuides';
import {DESK_BODY, deskBodyAt} from './PartModels';
import {PartBody} from './Parts';
import {boardBlocked, boardRect, snapBoard} from '../circuit/boards';
import {legCentre, PARTS} from '../circuit/parts';
import {PARTS as PART_DEFS} from '../circuit/parts';
import {SOCKETS, SOCKET_BY_ID, socketAt} from '../circuit/sockets';
import {buildNets} from '../circuit/solve';
import {Spring} from '../motion';
import {actions, autoColor, blocked, coveringPart, occupancy, toast, useStore} from '../store';

/** the desk around each servo or solar panel at the board's edge, which breadboards must keep clear of */
function servoRects() {
  return useStore
    .getState()
    .parts.filter((p) => p.type in DESK_BODY)
    .map((p) => {
      const b = deskBodyAt(p);
      const d = DESK_BODY[p.type]!;
      return {x0: b.x - d.width, x1: b.x + d.width, z0: b.z - d.half - 5, z1: b.z + d.half + 5};
    });
}

export function Interaction() {
  const invalidate = useThree((s) => s.invalidate);

  const move = (e: ThreeEvent<PointerEvent>) => {
    const {x, z} = e.point;
    ix.pointer = {x, z, on: true};
    ix.client = {x: e.clientX, y: e.clientY};
    const st = useStore.getState();
    const sock = socketAt(x, z, 1.35);
    const id = sock?.id ?? null;
    if (id !== st.hoverSocket) useStore.setState({hoverSocket: id});
    // over a hole, a breadboard's body or while placing: left-drag belongs to us, not the camera
    const onBoard = st.boards.some((q) => {
      const r = boardRect(q);
      return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
    });
    ix.overInteractive = !!sock || onBoard || !!st.placing || !!st.placingBoard || !!st.wiringFrom || !!ix.boardDrag;

    dragTo(x, z, e.clientX, e.clientY);
    if (st.placingBoard) {
      const bx = snapBoard(x);
      const bz = snapBoard(z);
      const reason = boardBlocked({size: st.placingBoard, x: bx, z: bz}, st.boards, servoRects());
      ix.boardGhost = {size: st.placingBoard, x: bx, z: bz, ok: !reason, reason, visible: true};
    }
    if (ix.boardDrag) {
      const d = ix.boardDrag;
      const b = st.boards.find((q) => q.id === d.id);
      if (b) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startZ) > 4) d.moved = true;
        if (d.moved) {
          const bx = snapBoard(x + d.offX);
          const bz = snapBoard(z + d.offZ);
          const reason = boardBlocked({size: b.size, x: bx, z: bz}, st.boards, servoRects(), b.id);
          ix.boardGhost = {size: b.size, x: bx, z: bz, ok: !reason, reason, visible: true};
        }
      }
    }
    if (st.placing) {
      const [cx, cz] = legCentre(st.placing.type, st.placing.rot);
      const s = snapPart(x, z, -cx, -cz);
      const reason = s.snapped ? blocked({type: st.placing.type, x: s.x, z: s.z, rot: st.placing.rot}) : 'Drop it on a breadboard';
      ix.ghost = {...st.placing, x: s.x, z: s.z, ok: !reason, reason, visible: true};
    }
    invalidate();
  };

  const leave = () => {
    ix.pointer.on = false;
    if (ix.ghost) ix.ghost.visible = false;
    if (ix.boardGhost && !ix.boardDrag) ix.boardGhost.visible = false;
    if (useStore.getState().hoverSocket) useStore.setState({hoverSocket: null});
    invalidate();
  };

  const down = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const st = useStore.getState();
    if (st.placing || st.placingBoard) return;
    const sock = socketAt(e.point.x, e.point.z, 1.35);
    if (!sock) {
      if (st.wiringFrom) {
        useStore.setState({wiringFrom: null});
        return;
      }
      // a breadboard on the desk: select it, and drag it to move it
      const b = st.boards.find((q) => {
        const r = boardRect(q);
        return e.point.x > r.x0 && e.point.x < r.x1 && e.point.z > r.z0 && e.point.z < r.z1;
      });
      if (b) {
        e.stopPropagation();
        useStore.setState({selection: {kind: 'board', id: b.id}});
        ix.boardDrag = {id: b.id, offX: b.x - e.point.x, offZ: b.z - e.point.z, moved: false, startX: e.clientX, startZ: e.clientY};
        ix.overInteractive = true;
      }
      return;
    }
    e.stopPropagation();
    if (st.meter) {
      const m = st.meter;
      if (occupancy(st.parts, st.wires).has(sock.id) || sock.id === (m.next === 'red' ? m.black : m.red)) {
        toast('That hole is already in use. Put the probe in a free hole connected to it.');
        return;
      }
      useStore.setState({meter: {...m, [m.next]: sock.id, next: m.next === 'red' ? 'black' : 'red'}});
      return;
    }
    if (!st.wiringFrom) {
      const used = occupancy(st.parts, st.wires);
      if (used.has(sock.id)) {
        toast('That hole is already in use');
        return;
      }
      const under = coveringPart(sock.id);
      if (under) {
        toast(`That hole is under the ${PART_DEFS[under.type].name.toLowerCase()}`);
        return;
      }
      useStore.setState({wiringFrom: sock.id, selection: null});
    }
  };

  // releases can land anywhere (even off the canvas), so listen on the window
  useEffect(() => {
    const up = () => {
      const st = useStore.getState();
      if (ix.boardDrag) {
        const d = ix.boardDrag;
        const g = ix.boardGhost;
        ix.boardDrag = null;
        ix.boardGhost = null;
        if (d.moved && g) {
          if (g.ok) actions.moveBoard(d.id, g.x, g.z);
          else toast(g.reason ?? 'It doesn’t fit there');
        }
        invalidate();
        return;
      }
      if (st.placingBoard && ix.boardGhost?.visible) {
        const g = ix.boardGhost;
        if (g.ok) {
          actions.addBoard(g.size, g.x, g.z);
          useStore.setState({placingBoard: null});
          ix.boardGhost = null;
        } else toast(g.reason ?? 'It doesn’t fit there');
        invalidate();
        return;
      }
      if (ix.drag) {
        const d = ix.drag;
        ix.drag = null;
        const part = st.parts.find((p) => p.id === d.id);
        if (part && d.moved) {
          if (d.ok && (d.x !== part.x || d.z !== part.z)) actions.movePart(part.id, d.x, d.z);
          else if (!d.ok) toast(d.reason ?? 'It doesn’t fit there');
        }
        invalidate();
        return;
      }
      if (st.placing && ix.ghost) {
        const g = ix.ghost;
        if (g.visible && g.ok) {
          actions.addPart(g.type, g.x, g.z, g.rot, g.props);
          useStore.setState({placing: null});
          ix.ghost = null;
        } else if (g.visible) toast(g.reason ?? 'It doesn’t fit there');
        invalidate();
        return;
      }
      if (st.wiringFrom && st.hoverSocket && st.hoverSocket !== st.wiringFrom) {
        const used = occupancy(st.parts, st.wires);
        if (used.has(st.hoverSocket)) {
          toast('That hole is already in use');
          return;
        }
        const under = coveringPart(st.hoverSocket);
        if (under) {
          toast(`That hole is under the ${PART_DEFS[under.type].name.toLowerCase()}`);
          return;
        }
        const from = SOCKET_BY_ID.get(st.wiringFrom)!;
        const to = SOCKET_BY_ID.get(st.hoverSocket)!;
        const fixed = [from.bus, to.bus].find((b) => /^(GND|3V3|5V)$|^rail/.test(b));
        const color = st.wireColor === 'auto' ? autoColor(fixed, st.wires.length) : st.wireColor;
        actions.addWire(st.wiringFrom, st.hoverSocket, color);
        useStore.setState({wiringFrom: null});
      }
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [invalidate]);

  return (
    <group>
      <mesh
        position-y={PLANE_Y}
        rotation-x={-Math.PI / 2}
        onPointerMove={move}
        onPointerDown={down}
        onPointerLeave={leave}
        onClick={(e) => {
          // a press that moved was a drag (a part or the camera), not a click on empty board
          if (e.delta > 4) return;
          // the plane sits at breadboard height, so it is hit before anything on the table (the
          // servo): only a click on nothing else clears the selection
          if (e.intersections.some((i) => i.eventObject !== e.eventObject)) return;
          const st = useStore.getState();
          const onBoard = st.boards.some((q) => {
            const r = boardRect(q);
            return e.point.x > r.x0 && e.point.x < r.x1 && e.point.z > r.z0 && e.point.z < r.z1;
          });
          if (!onBoard && !st.placing && !st.placingBoard && !st.wiringFrom && !socketAt(e.point.x, e.point.z, 1.35) && st.selection) useStore.setState({selection: null});
        }}
      >
        <planeGeometry args={[600, 600]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <NetHighlight />
      <LegGuides />
      <WirePreview />
      <Ghost />
      <Probes />
    </group>
  );
}

// ---------------------------------------------------------------------------------- hover feedback

const MAX_MARKS = 160;

function NetHighlight() {
  const hover = useStore((s) => s.hoverSocket);
  const from = useStore((s) => s.wiringFrom);
  const parts = useStore((s) => s.parts);
  const wires = useStore((s) => s.wires);
  const inst = useRef<THREE.InstancedMesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const pulse = useRef(new Spring(0, 0, 'pop'));

  const marks = useMemo(() => {
    const focus = hover ?? from;
    if (!focus) return [];
    const nets = buildNets(parts, wires);
    const net = nets.find(SOCKET_BY_ID.get(focus)!.bus);
    return SOCKETS.filter((s) => nets.find(s.bus) === net).slice(0, MAX_MARKS);
  }, [hover, from, parts, wires]);

  useEffect(() => {
    const m = inst.current;
    if (!m) return;
    const o = new THREE.Object3D();
    marks.forEach((s, i) => {
      o.position.set(s.x, s.y + 0.06, s.z);
      o.rotation.set(-Math.PI / 2, 0, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.count = marks.length;
    m.instanceMatrix.needsUpdate = true;
    pulse.current.x = 0.4;
    pulse.current.target = 1;
  }, [marks]);

  useFrame((state, dt) => {
    const r = ring.current;
    const focus = hover ?? from;
    if (!r) return;
    r.visible = !!focus;
    if (focus) {
      const s = SOCKET_BY_ID.get(focus)!;
      r.position.set(s.x, s.y + 0.08, s.z);
      const k = pulse.current.step(dt);
      r.scale.setScalar(k);
      if (!pulse.current.settled) state.invalidate();
    }
  });

  return (
    <group>
      <instancedMesh ref={inst} args={[undefined, undefined, MAX_MARKS]} frustumCulled={false} renderOrder={5}>
        <planeGeometry args={[1.5, 1.5]} />
        <meshBasicMaterial color="#30d158" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} renderOrder={6} visible={false}>
        <ringGeometry args={[1.25, 1.85, 28]} />
        <meshBasicMaterial color="#219cbc" depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function WirePreview() {
  const from = useStore((s) => s.wiringFrom);
  const line = useRef<React.ComponentRef<typeof QuadraticBezierLine>>(null);
  const points = useRef({a: new THREE.Vector3(), b: new THREE.Vector3(), mid: new THREE.Vector3()});
  useFrame(() => {
    if (!from || !line.current) return;
    const s = SOCKET_BY_ID.get(from)!;
    const hov = useStore.getState().hoverSocket;
    const t = hov ? SOCKET_BY_ID.get(hov)! : null;
    const {a, b, mid} = points.current;
    a.set(s.x, s.y + 6.5, s.z);
    if (t) b.set(t.x, t.y + 6.5, t.z);
    else b.set(ix.pointer.x, PLANE_Y + 6.5, ix.pointer.z);
    const lift = Math.min(28, 4 + a.distanceTo(b) * 0.2);
    mid.copy(a).add(b).multiplyScalar(0.5);
    mid.y += lift * 1.3;
    line.current.setPoints(a, b, mid);
  });
  if (!from) return null;
  const s = SOCKET_BY_ID.get(from)!;
  return (
    <QuadraticBezierLine
      ref={line}
      start={[s.x, s.y + 6.5, s.z]}
      end={[s.x, s.y + 6.5, s.z]}
      color="#219cbc"
      lineWidth={3.2}
      dashed
      dashScale={0.6}
      dashSize={2}
      gapSize={1.2}
      transparent
      opacity={0.9}
    />
  );
}

function Ghost() {
  const placing = useStore((s) => s.placing);
  const g = useRef<THREE.Group>(null);
  const tint = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!g.current || !ix.ghost) return;
    const gh = ix.ghost;
    g.current.visible = gh.visible;
    g.current.position.set(gh.x, PLANE_Y + 4 + Math.sin(state.clock.elapsedTime * 4) * 0.6, gh.z);
    if (tint.current) ((tint.current.material as THREE.MeshBasicMaterial).color as THREE.Color).set(gh.ok ? '#219cbc' : '#ff453a');
    state.invalidate();
  });
  if (!placing) return null;
  const legs = PARTS[placing.type].legs.length;
  const [cx, cz] = legCentre(placing.type, placing.rot);
  return (
    <group ref={g} visible={false}>
      <mesh ref={tint} position={[cx, -3.9, cz]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[Math.max(6, legs * 3), 6]} />
        <meshBasicMaterial transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <group rotation-y={(-placing.rot * Math.PI) / 2}>
        <PartBody type={placing.type} props={placing.props} ghost />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------- multimeter probes

function Probe({socket, color}: {socket: string | null; color: string}) {
  if (!socket) return null;
  const s = SOCKET_BY_ID.get(socket)!;
  // straight up and narrower than the 2.54 mm pitch, so it never covers the neighbouring holes;
  // the long tip lifts the handle clear of leg and wire plugs
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh position-y={4}>
        <cylinderGeometry args={[0.16, 0.05, 8, 8]} />
        <meshStandardMaterial color="#d7dbe0" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position-y={13}>
        <cylinderGeometry args={[0.95, 0.75, 10, 16]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      <mesh position-y={8.3}>
        <cylinderGeometry args={[1.1, 1.1, 0.6, 16]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
    </group>
  );
}

function Probes() {
  const meter = useStore((s) => s.meter);
  if (!meter) return null;
  return (
    <group>
      <Probe socket={meter.red} color="#e5322b" />
      <Probe socket={meter.black} color="#26272b" />
    </group>
  );
}
