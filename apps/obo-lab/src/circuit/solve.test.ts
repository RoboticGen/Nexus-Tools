import {describe, expect, it} from 'vitest';
import {inRect, keepoutWorld, legSockets, clearOfHeaders, rectsOverlap, type Part} from './parts';
import {SOCKET_BY_ID} from './sockets';
import {solve, type PinState, type Wire} from './solve';

const at = (id: string) => {
  const s = SOCKET_BY_ID.get(id)!;
  return {x: s.x, z: s.z};
};
const part = (id: string, type: Part['type'], hole: string, props: Part['props'] = {}, rot = 0): Part => ({id, type, ...at(hole), rot, props});
const wire = (a: string, b: string): Wire => ({id: `${a}-${b}`, a, b, color: 'red'});
const out = (level: 0 | 1): PinState => ({mode: 'out', pull: null, level, pwm: null});

// LED anode in e10, cathode in e11; 220 Ω from d11 to d15; d15 strip -> GND; D4 -> a10
const blink = (level: 0 | 1, extra: Partial<{ohms: number}> = {}) =>
  solve({
    parts: [part('led1', 'led', 'bb:e10'), part('r1', 'resistor', 'bb:d11', {ohms: extra.ohms ?? 220})],
    wires: [wire('h1:D4', 'bb:a10'), wire('bb:a15', 'h1:GND')],
    pins: {4: out(level)},
    pressed: new Set(),
  });

describe('sockets', () => {
  it('maps header labels to GPIO nets and holes to column strips', () => {
    expect(SOCKET_BY_ID.get('h1:D23')!.bus).toBe('GPIO23');
    expect(SOCKET_BY_ID.get('h2:VIN')!.bus).toBe('5V');
    expect(SOCKET_BY_ID.get('bb:a3')!.bus).toBe(SOCKET_BY_ID.get('bb:e3')!.bus);
    expect(SOCKET_BY_ID.get('bb:e3')!.bus).not.toBe(SOCKET_BY_ID.get('bb:f3')!.bus);
  });
  it('seats every leg of a button that straddles the gap', () => {
    expect(legSockets(part('b', 'button', 'bb:d5')).map((s) => s?.label)).toEqual(['d5', 'd7', 'g5', 'g7']);
  });
});

describe('solver', () => {
  it('lights an LED through a resistor only when the pin is high', () => {
    expect(blink(1).leds.led1).toBeGreaterThan(0.4);
    expect(blink(0).leds.led1).toBe(0);
    expect(blink(1).warnings).toHaveLength(0);
  });

  it('warns when an LED has no resistor', () => {
    const r = blink(1, {ohms: 0.001});
    expect(r.warnings.some((w) => w.key === 'hot-led1')).toBe(true);
  });

  it('reads a button with the internal pull-up', () => {
    const run = (pressed: boolean) =>
      solve({
        parts: [part('b1', 'button', 'bb:d5')],
        wires: [wire('h1:D4', 'bb:a5'), wire('bb:a7', 'h1:GND')],
        pins: {4: {mode: 'in', pull: 'up', level: 0, pwm: null}},
        pressed: new Set(pressed ? ['b1'] : []),
      }).pinVolts[4];
    expect(run(false)).toBeGreaterThan(3.2);
    expect(run(true)).toBeLessThan(0.1);
  });

  it('flags a floating input', () => {
    const r = solve({parts: [], wires: [], pins: {4: {mode: 'in', pull: null, level: 0, pwm: null}}, pressed: new Set()});
    expect(r.pinFloating[4]).toBe(true);
  });

  it('divides the voltage with a potentiometer', () => {
    const r = solve({
      parts: [part('p1', 'pot', 'bb:f20', {pos: 0.25})],
      wires: [wire('h1:GND', 'bb:j20'), wire('h2:D34', 'bb:j21'), wire('bb:j22', 'h1:3V3')],
      pins: {},
      pressed: new Set(),
    });
    expect(r.pinVolts[34]).toBeCloseTo(3.3 * 0.25, 1);
  });

  it('detects a short between 3V3 and GND', () => {
    const r = solve({parts: [], wires: [wire('h1:3V3', 'bb:a1'), wire('bb:b1', 'h1:GND')], pins: {}, pressed: new Set()});
    expect(r.shorted).toBe(true);
  });

  it('drives the on-board LED from GPIO2', () => {
    expect(solve({parts: [], wires: [], pins: {2: out(1)}, pressed: new Set()}).onboardLed).toBeGreaterThan(0.5);
  });

  it('angles a servo from a 50 Hz PWM signal', () => {
    const r = solve({
      parts: [part('s1', 'servo', 'bb:a25')],
      wires: [wire('bb:b25', 'h2:GND'), wire('bb:b26', 'h2:VIN'), wire('bb:b27', 'h2:D13')],
      pins: {13: {mode: 'out', pull: null, level: 0, pwm: {freq: 50, duty: 77 / 1023}}},
      pressed: new Set(),
    });
    expect(r.servos.s1).toBeGreaterThan(80);
    expect(r.servos.s1).toBeLessThan(100);
  });
});

describe('examples', async () => {
  const {EXAMPLES} = await import('../examples');
  for (const ex of EXAMPLES) {
    it(`${ex.title}: every leg is seated and no hole is used twice`, () => {
      const used = new Map<string, string>();
      for (const p of ex.parts) {
        legSockets(p).forEach((s, i) => {
          expect(s, `${p.id} leg ${i}`).toBeDefined();
          expect(used.has(s!.id), `${s!.id} reused by ${p.id}`).toBe(false);
          used.set(s!.id, p.id);
        });
      }
      for (const w of ex.wires) {
        for (const end of [w.a, w.b]) {
          expect(SOCKET_BY_ID.has(end)).toBe(true);
          expect(used.has(end), `${end} reused by ${w.id}`).toBe(false);
          used.set(end, w.id);
        }
      }
      // bodies must not overlap other bodies, legs or wire plugs
      for (const p of ex.parts) {
        const k = keepoutWorld(p);
        if (k) expect(clearOfHeaders(k), `${p.id} covers the DevKit's headers`).toBe(true);
        for (const o of ex.parts) {
          if (o === p) continue;
          const ko = keepoutWorld(o);
          if (k && ko) expect(rectsOverlap(k, ko), `${p.id} overlaps ${o.id}`).toBe(false);
          if (k) for (const s of legSockets(o)) expect(inRect(k, s!.x, s!.z), `${o.id} leg under ${p.id}`).toBe(false);
        }
        if (k) for (const w of ex.wires) for (const e of [w.a, w.b]) expect(inRect(k, SOCKET_BY_ID.get(e)!.x, SOCKET_BY_ID.get(e)!.z), `${w.id} under ${p.id}`).toBe(false);
      }
      expect(() => solve({parts: ex.parts, wires: ex.wires, pins: {}, pressed: new Set()})).not.toThrow();
    });
  }
});
