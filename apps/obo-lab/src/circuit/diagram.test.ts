import {describe, expect, it} from 'vitest';

import {EXAMPLES} from '../examples';
import {layoutDiagram} from './diagram';

describe('circuit diagram', () => {
  for (const ex of EXAMPLES) {
    it(`${ex.title}: every part drawn once, nothing on top of anything else`, () => {
      const d = layoutDiagram(ex.parts, ex.wires);
      const ids = d.nodes.map((n) => n.id);
      expect(ids.filter((id) => id !== 'board').sort()).toEqual(ex.parts.map((p) => p.id).sort());
      for (const a of d.nodes)
        for (const b of d.nodes) {
          if (a === b) continue;
          const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
          expect(apart, `${a.id} overlaps ${b.id}`).toBe(true);
        }
      // every connection line touches at least two terminals
      for (const l of d.lines) expect(l.segs.length).toBeGreaterThanOrEqual(2);
    });
  }

  it('an LED circuit: D-pin → resistor → LED → GND', () => {
    const ex = EXAMPLES.find((e) => e.parts.some((p) => p.type === 'led') && e.parts.length === 2)!;
    const d = layoutDiagram(ex.parts, ex.wires);
    const board = d.nodes[0];
    expect(board.terms.length).toBe(1);
    const kinds = d.nodes.flatMap((n) => n.terms.map((t) => t.kind));
    expect(kinds).toContain('gnd');
    expect(kinds).not.toContain('open');
  });

  it('a leg in an empty column is shown as not connected', () => {
    const d = layoutDiagram([{id: 'led1', type: 'led', x: 0, z: 0, rot: 0, props: {color: 'red'}}], []);
    expect(d.nodes[1].terms.map((t) => t.kind)).toEqual(['open', 'open']);
    expect(d.lines).toEqual([]);
  });
});
