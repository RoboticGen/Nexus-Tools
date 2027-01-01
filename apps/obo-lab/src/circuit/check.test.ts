import {describe, expect, it} from 'vitest';

import {EXAMPLES} from '../examples';
import {checkCircuit} from './check';
import {SOCKET_BY_ID} from './sockets';

import type {Part, PartType} from './parts';
import type {Wire} from './solve';

const at = (id: string, type: PartType, hole: string, props = {}, rot = 0): Part => {
  const s = SOCKET_BY_ID.get(`bb:${hole}`)!;
  return {id, type, x: s.x, z: s.z, rot, props};
};
const w = (id: string, a: string, b: string): Wire => ({id, a, b, color: '#000'});
const keys = (parts: Part[], wires: Wire[]) => checkCircuit(parts, wires).map((p) => p.key.replace(/-.*/, ''));

// D25 -> LED (e10 +, e11 −) -> 220 Ω (b11..b15) -> GND
const led = (hole = 'e10') => at('led1', 'led', hole, {color: 'red'});
const res = at('r1', 'resistor', 'b11', {ohms: 220});
const good = [w('w1', 'h2:D25', 'bb:a10'), w('w2', 'bb:a15', 'h1:GND')];

describe('circuit check', () => {
  for (const ex of EXAMPLES)
    it(`${ex.title} has no problems`, () => {
      expect(checkCircuit(ex.parts, ex.wires)).toEqual([]);
    });

  it('a correct LED circuit passes', () => expect(keys([led(), res], good)).toEqual([]));

  it('finds a backwards LED', () => {
    const back = at('led1', 'led', 'e11', {color: 'red'}, 2); // turned around: + in e11, − in e10
    expect(keys([back, res], good)).toContain('rev');
  });

  it('finds an LED with no resistor', () => {
    expect(keys([led()], [w('w1', 'h2:D25', 'bb:a10'), w('w2', 'bb:a11', 'h1:GND')])).toContain('nores');
  });

  it('finds a leg left alone in its column', () => {
    expect(keys([led(), res], [good[0]])).toContain('open');
  });

  it('finds both legs in one column', () => {
    const along = at('r1', 'resistor', 'a11', {ohms: 220}, 1); // turned to run down column 11
    expect(keys([led(), along], good)).toContain('same');
  });

  it("finds an RGB LED's common leg on the wrong rail for its type", () => {
    const rgb = (common: 'cathode' | 'anode', to: string) =>
      keys([at('rgb1', 'rgbled', 'e10', {common})], [w('w1', 'bb:a11', to)]);
    expect(rgb('cathode', 'h1:GND')).not.toContain('common');
    expect(rgb('cathode', 'h1:3V3')).toContain('common');
    expect(rgb('anode', 'h1:3V3')).not.toContain('common');
    expect(rgb('anode', 'h1:GND')).toContain('common');
  });

  it('finds a short circuit and a pin wired to GND', () => {
    expect(keys([], [w('w1', 'h1:3V3', 'h2:GND')])).toContain('short');
    expect(keys([], [w('w1', 'h2:D25', 'h1:GND')])).toContain('pin');
  });

  it('treats a solar cell as the power source of its own circuit', () => {
    const sun = at('s1', 'solar', 'f20');
    const lamp = at('led1', 'led', 'i11', {color: 'red'});
    const r = at('r1', 'resistor', 'h7', {ohms: 220});
    expect(keys([sun, r, lamp], [w('w1', 'bb:g20', 'bb:j7'), w('w2', 'bb:j12', 'bb:g21')])).toEqual([]);
    expect(keys([sun, lamp], [w('w1', 'bb:g20', 'bb:j11'), w('w2', 'bb:j12', 'bb:g21')])).toContain('nores');
    const back = at('led1', 'led', 'i12', {color: 'red'}, 2);
    expect(keys([sun, r, back], [w('w1', 'bb:g20', 'bb:j7'), w('w2', 'bb:j12', 'bb:g21')])).toContain('rev');
  });

  it('finds a module with no power', () => {
    const pir = at('p1', 'pir', 'f16');
    expect(keys([pir], [w('w1', 'h1:GND', 'bb:j16'), w('w2', 'h2:D27', 'bb:j17')])).toContain('pwr');
  });
});
