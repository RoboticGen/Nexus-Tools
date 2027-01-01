import {describe, expect, it} from 'vitest';

import {BEEP_OHMS, measureOhms, measureVolts} from './meter';
import {SOCKET_BY_ID} from './sockets';
import {solve, type Wire} from './solve';

import type {Part} from './parts';

const at = (id: string) => {
  const s = SOCKET_BY_ID.get(id)!;
  return {x: s.x, z: s.z};
};
const part = (id: string, type: Part['type'], hole: string, props: Part['props'] = {}): Part => ({id, type, ...at(hole), rot: 0, props});
const wire = (a: string, b: string): Wire => ({id: `${a}-${b}`, a, b, color: 'red'});
const none = new Set<string>();

describe('ohmmeter', () => {
  it('reads 0 Ω along one column strip and through a wire', () => {
    expect(measureOhms([], [], none, 'bb:a3', 'bb:e3')).toBe(0);
    expect(measureOhms([], [wire('bb:a3', 'bb:a9')], none, 'bb:b3', 'bb:c9')).toBe(0);
  });

  it('shows open (OL) across the middle gap and between unconnected strips', () => {
    expect(measureOhms([], [], none, 'bb:e3', 'bb:f3')).toBe(Infinity);
    expect(measureOhms([], [], none, 'h1:3V3', 'h1:GND')).toBe(Infinity);
  });

  it('reads a resistor, series and parallel pairs', () => {
    const r1 = part('r1', 'resistor', 'bb:a10', {ohms: 220});
    expect(measureOhms([r1], [], none, 'bb:c10', 'bb:c14')).toBeCloseTo(220, 3);
    // probes swapped give the same value
    expect(measureOhms([r1], [], none, 'bb:c14', 'bb:c10')).toBeCloseTo(220, 3);
    const series = [r1, part('r2', 'resistor', 'bb:b14', {ohms: 1000})];
    expect(measureOhms(series, [], none, 'bb:c10', 'bb:c18')).toBeCloseTo(1220, 2);
    const parallel = [r1, part('r2', 'resistor', 'bb:b10', {ohms: 220})];
    expect(measureOhms(parallel, [], none, 'bb:c10', 'bb:c14')).toBeCloseTo(110, 3);
  });

  it('only conducts through a button while it is held', () => {
    const b = [part('b1', 'button', 'bb:e5')];
    expect(measureOhms(b, [], none, 'bb:a5', 'bb:a7')).toBe(Infinity);
    expect(measureOhms(b, [], new Set(['b1']), 'bb:a5', 'bb:a7')).toBeLessThan(BEEP_OHMS);
  });

  it('reads 10 kΩ end to end on the pot and splits at the wiper', () => {
    const p = [part('p1', 'pot', 'bb:a20', {pos: 0.25})];
    expect(measureOhms(p, [], none, 'bb:b20', 'bb:b22')).toBeCloseTo(10_000, 0);
    // A is the GND end and turning right moves the wiper toward B: a quarter turn is 2.5 kΩ from A
    expect(measureOhms(p, [], none, 'bb:b20', 'bb:b21')).toBeCloseTo(2500, 0);
    expect(measureOhms(p, [], none, 'bb:b21', 'bb:b22')).toBeCloseTo(7500, 0);
  });

  it('treats an LED as open', () => {
    expect(measureOhms([part('l1', 'led', 'bb:a10')], [], none, 'bb:b10', 'bb:b11')).toBe(Infinity);
  });
});

describe('voltmeter', () => {
  it('reads the 3V3 rail against GND, negative with the probes swapped', () => {
    const r = solve({parts: [], wires: [], pins: {}, pressed: none});
    expect(measureVolts(r, 'h1:3V3', 'h1:GND')).toBeCloseTo(3.3, 1);
    expect(measureVolts(r, 'h1:GND', 'h1:3V3')).toBeCloseTo(-3.3, 1);
    expect(measureVolts(r, 'h2:VIN', 'h2:GND')).toBeCloseTo(5, 1);
  });

  it('splits the voltage across an LED and its resistor', () => {
    const run = (level: 0 | 1) =>
      solve({
        parts: [part('led1', 'led', 'bb:e10'), part('r1', 'resistor', 'bb:d11', {ohms: 220})],
        wires: [wire('h1:D4', 'bb:a10'), wire('bb:a15', 'h1:GND')],
        pins: {4: {mode: 'out', pull: null, level, pwm: null}},
        pressed: none,
      });
    const on = run(1);
    const led = measureVolts(on, 'bb:b10', 'bb:b11');
    const res = measureVolts(on, 'bb:c11', 'bb:c15');
    expect(led).toBeGreaterThan(1.8);
    expect(led).toBeLessThan(2.2);
    expect(led + res).toBeCloseTo(measureVolts(on, 'h1:D4', 'h1:GND'), 3);
    expect(measureVolts(run(0), 'bb:c11', 'bb:c15')).toBeCloseTo(0, 3);
  });
});
