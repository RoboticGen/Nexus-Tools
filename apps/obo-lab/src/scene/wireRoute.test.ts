import {describe, expect, it} from 'vitest';

import {SOCKET_BY_ID} from '../circuit/sockets';
import {EXAMPLES} from '../examples';
import {MAX_RISE, PLUG_H, layWires, obstacles} from './wireRoute';

import type {Wire} from '../circuit/solve';


const rise = (w: Wire, pts: {y: number}[]) => Math.max(...pts.map((p) => p.y)) - (Math.max(SOCKET_BY_ID.get(w.a)!.y, SOCKET_BY_ID.get(w.b)!.y) + PLUG_H);

describe('wire routing', () => {
  for (const ex of EXAMPLES) {
    it(`${ex.title}: every cable stays low and clears the parts`, () => {
      const curves = layWires(ex.parts, ex.wires);
      const obs = obstacles(ex.parts);
      curves.forEach((c, i) => {
        const w = ex.wires[i];
        const pts = c.getPoints(64);
        expect(rise(w, pts), `${w.id} stands too tall`).toBeLessThanOrEqual(MAX_RISE + 0.01);
        const a = SOCKET_BY_ID.get(w.a)!;
        const b = SOCKET_BY_ID.get(w.b)!;
        for (const o of obs) {
          const at = (x: number, z: number) => x > o.x0 - 0.5 && x < o.x1 + 0.5 && z > o.z0 - 0.5 && z < o.z1 + 0.5;
          if (at(a.x, a.z) || at(b.x, b.z)) continue;
          for (const p of pts) if (p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1) expect(p.y, `${w.id} goes through a part`).toBeGreaterThan(o.top);
        }
      });
    });
  }

  it('a bundle of wires from neighbouring pins to neighbouring rows stays a normal height', () => {
    const pins = ['h2:D13', 'h2:D12', 'h2:D14', 'h2:D27', 'h2:D26', 'h2:D25'];
    const wires: Wire[] = pins.map((p, i) => ({id: `w${i}`, a: p, b: `bb:a${20 + i}`, color: '#f00'}));
    const curves = layWires([], wires);
    curves.forEach((c, i) => expect(rise(wires[i], c.getPoints(64))).toBeLessThan(30));
  });

  it('cables bend smoothly: no sharp corners anywhere', () => {
    for (const ex of EXAMPLES)
      layWires(ex.parts, ex.wires).forEach((c, i) => {
        const pts = c.getSpacedPoints(160);
        for (let j = 1; j < pts.length - 1; j++) {
          const u = pts[j].clone().sub(pts[j - 1]).normalize();
          const v = pts[j + 1].clone().sub(pts[j]).normalize();
          expect((Math.acos(Math.min(1, u.dot(v))) * 180) / Math.PI, `${ex.title} ${ex.wires[i].id}`).toBeLessThan(15);
        }
      });
  });
});
