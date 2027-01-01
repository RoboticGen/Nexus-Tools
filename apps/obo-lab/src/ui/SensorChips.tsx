// Little controls that float next to sensors in 3D (light level, motion, distance). They are
// plain DOM in the app's own React tree, moved by the scene each time it renders a frame, so
// they cost nothing while the camera is still and never fight React like per-chip roots did.

import {useLayoutEffect, useRef} from 'react';
import * as THREE from 'three';
import {useShallow} from 'zustand/react/shallow';

import {P} from '../board/layout';
import {ix} from '../scene/ix';
import {deskBodyAt} from '../scene/PartModels';
import {actions, useStore} from '../store';

import type {Part} from '../circuit/parts';

/** where each sensor's chip floats, relative to its leg 0 before rotation (mm) */
const ANCHOR: Partial<Record<Part['type'], [number, number, number]>> = {
  ldr: [P / 2, 13, 0],
  solar: [0, 6, 0],
  pir: [P, 26, -12],
  ultrasonic: [1.5 * P, 34, 4],
};

function anchorOf(p: Part) {
  const a = ANCHOR[p.type]!;
  // the panel lies on the desk, away from its plug
  if (p.type === 'solar') return deskBodyAt(p).add(new THREE.Vector3(...a));
  const v = new THREE.Vector3(a[0], a[1], a[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), (-p.rot * Math.PI) / 2);
  return v.add(new THREE.Vector3(p.x, 10.1, p.z));
}

function Chip({part}: {part: Part}) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!el.current) return;
    ix.chips.set(part.id, {el: el.current, at: anchorOf(part)});
    ix.repositionChips?.();
    return () => {
      ix.chips.delete(part.id);
    };
  }, [part]);
  const p = part.props;
  return (
    <div
      className="sensor-chip"
      ref={el}
      onPointerDown={(e) => {
        // using a sensor's control also selects it, so the inspector (and Delete) apply to it
        e.stopPropagation();
        useStore.setState({selection: {kind: 'part', id: part.id}, wiringFrom: null});
      }}
    >
      {(part.type === 'ldr' || part.type === 'solar') && (
        <>
          <span aria-hidden>☀</span>
          <input type="range" min={0} max={1} step={0.01} value={p.light ?? 0.5} aria-label="Light level" onChange={(e) => actions.setProps(part.id, {light: +e.target.value}, false)} />
        </>
      )}
      {part.type === 'pir' && (
        <button className={p.motion ? 'chip-on' : ''} onClick={() => actions.setProps(part.id, {motion: !p.motion}, false)}>
          {p.motion ? '👋 Moving' : '🫥 Still'}
        </button>
      )}
      {part.type === 'ultrasonic' && (
        <>
          <span>{Math.round(p.cm ?? 30)} cm</span>
          <input type="range" min={2} max={200} step={1} value={p.cm ?? 30} aria-label="Distance to object (cm)" onChange={(e) => actions.setProps(part.id, {cm: +e.target.value}, false)} />
        </>
      )}
    </div>
  );
}

export function SensorChips() {
  const parts = useStore(useShallow((s) => s.parts.filter((p) => p.type in ANCHOR)));
  return (
    <div className="sensor-chips" aria-label="Sensor controls">
      {parts.map((p) => (
        <Chip key={p.id} part={p} />
      ))}
    </div>
  );
}
