import {describe, expect, it} from 'vitest';

import {inRect, keepoutWorld, legSockets, clearOfHeaders, pixelColors, rectsOverlap, PARTS, TRAY_GROUPS, type Part} from './parts';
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

describe('tray', () => {
  it('lists every part exactly once', () => {
    expect(TRAY_GROUPS.flatMap((g) => g.types).sort()).toEqual(Object.keys(PARTS).sort());
  });
});

describe('sockets', () => {
  it('maps header labels to GPIO nets and holes to column strips', () => {
    expect(SOCKET_BY_ID.get('h1:D23')!.bus).toBe('GPIO23');
    expect(SOCKET_BY_ID.get('h2:VIN')!.bus).toBe('5V');
    expect(SOCKET_BY_ID.get('bb:a3')!.bus).toBe(SOCKET_BY_ID.get('bb:e3')!.bus);
    expect(SOCKET_BY_ID.get('bb:e3')!.bus).not.toBe(SOCKET_BY_ID.get('bb:f3')!.bus);
  });
  it('seats every leg of a button that straddles the gap', () => {
    // a 6x6 mm switch: its legs are three pitches apart, either side of the gap
    expect(legSockets(part('b', 'button', 'bb:e5')).map((s) => s?.label)).toEqual(['e5', 'e7', 'f5', 'f7']);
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

describe('RGB LED', () => {
  // red leg e10 through 220 Ω (d10-d14) to D4; the common leg e11 to GND or 3V3
  const red = (common: 'cathode' | 'anode', level: 0 | 1) =>
    solve({
      parts: [part('rgb1', 'rgbled', 'bb:e10', {common}), part('r1', 'resistor', 'bb:d10', {ohms: 220})],
      wires: [wire('h1:D4', 'bb:a14'), wire('bb:a11', common === 'anode' ? 'h1:3V3' : 'h1:GND')],
      pins: {4: out(level)},
      pressed: new Set(),
    }).rgb.rgb1?.[0] ?? 0;

  it('lights on a high pin when common cathode', () => {
    expect(red('cathode', 1)).toBeGreaterThan(0.3);
    expect(red('cathode', 0)).toBe(0);
  });

  it('lights on a low pin when common anode', () => {
    expect(red('anode', 0)).toBeGreaterThan(0.2);
    expect(red('anode', 1)).toBe(0);
  });
});

describe('solar cell', () => {
  // panel + in f20, − in f21 -> 220 Ω (h7..h11) -> LED (i11 +, i12 −) -> back to −, no board at all
  const light = (sun: number, ohms = 220) =>
    solve({
      parts: [part('s1', 'solar', 'bb:f20', {light: sun}), part('r1', 'resistor', 'bb:h7', {ohms}), part('led1', 'led', 'bb:i11')],
      wires: [wire('bb:g20', 'bb:j7'), wire('bb:j12', 'bb:g21')],
      pins: {},
      pressed: new Set(),
    });

  it('lights an LED on its own, dimmer in less light and off in the dark', () => {
    expect(light(1).leds.led1).toBeGreaterThan(0.8);
    expect(light(0.1).leds.led1).toBeGreaterThan(0);
    expect(light(0.1).leds.led1).toBeLessThan(light(1).leds.led1);
    expect(light(0).leds.led1).toBe(0);
  });

  it('gives about 6 V open-circuit and sags under load', () => {
    const open = solve({parts: [part('s1', 'solar', 'bb:f20', {light: 1})], wires: [wire('bb:g21', 'h1:GND')], pins: {}, pressed: new Set()});
    expect(open.volts('s1:+')).toBeCloseTo(6, 1);
    const loaded = light(1, 100);
    expect(loaded.volts('s1:+')! - loaded.volts('s1:-')!).toBeLessThan(5);
  });

  it('warns when it puts more than 3.3 V on a pin', () => {
    const r = solve({parts: [part('s1', 'solar', 'bb:f20', {light: 1})], wires: [wire('bb:g20', 'h2:D35'), wire('bb:g21', 'h1:GND')], pins: {}, pressed: new Set()});
    expect(r.warnings.some((w) => w.key === 'high-GPIO35')).toBe(true);
  });

  it('never pushes more than its 60 mA, so a bare LED survives but is warned about', () => {
    const r = light(1, 0.001);
    expect(r.warnings.some((w) => w.key === 'hot-led1')).toBe(true);
    expect(r.shorted).toBe(false);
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
      const high = solve({parts: ex.parts, wires: ex.wires, pins: {}, pressed: new Set()}).warnings.filter((w) => w.key.startsWith('high-'));
      expect(high, 'a pin over 3.3 V').toEqual([]);
    });
  }
});

describe('battery rails', () => {
  const sonar = (vcc: string, rails?: {v5: number; v33: number}) =>
    solve({parts: [part('us1', 'ultrasonic', 'bb:e20')], wires: [wire(vcc, 'bb:a20'), wire('bb:a23', 'h1:GND')], pins: {}, pressed: new Set(), rails}).warnings.find((w) => w.key === 'us-us1')?.text;
  it('blames the sagging rail, not the wiring, when HC-SR04 is on VIN', () => {
    expect(sonar('h2:VIN', {v5: 4.3, v33: 3.2})).toMatch(/rail is down to 4\.3 V/);
    expect(sonar('h2:VIN')).toBeUndefined();
    expect(sonar('h1:3V3')).toMatch(/not 3V3/);
  });
});

describe('DHT and NeoPixel', () => {
  // VCC in j18, DATA/DIN in j19, GND in j20; wires land on the same column strips (f..j)
  const sensor = (type: 'dht' | 'neopixel', vcc: string | null, props: Part['props'] = {}) =>
    solve({
      parts: [part('s1', type, 'bb:j18', props)],
      wires: [...(vcc ? [wire(vcc, 'bb:f18')] : []), wire('h1:D4', 'bb:f19'), wire('h2:GND', 'bb:f20')],
      pins: {},
      pressed: new Set(),
    });

  it('answers on the DATA pin with the sensor slider values once powered', () => {
    const r = sensor('dht', 'h1:3V3', {tempC: 31, humidity: 62});
    expect([r.dht[8], r.dht[9]]).toEqual([31, 62]);
    expect(Number.isNaN(r.dht[10])).toBe(true);
    expect(Number.isNaN(sensor('dht', null, {tempC: 31}).dht[8])).toBe(true);
  });

  it('turns GRB bytes into RGB per pixel, for any chain length', () => {
    const grb = new Uint8Array([16, 255, 1, 0, 0, 9, 7, 7, 7]);
    expect(Array.from(pixelColors(grb, 3, 1)).map((v) => Math.round(v * 255))).toEqual([255, 16, 1]);
    // three pixels of data on a 4-pixel ring: the last one stays dark
    expect(Array.from(pixelColors(grb, 3, 4)).map((v) => Math.round(v * 255))).toEqual([255, 16, 1, 0, 0, 9, 7, 7, 7, 0, 0, 0]);
    // RGBW adds the white channel to all three
    expect(Array.from(pixelColors(new Uint8Array([0, 100, 0, 50]), 4, 1)).map((v) => Math.round(v * 255))).toEqual([150, 50, 50]);
  });

  it('powers a NeoPixel stick from VIN or 3V3 but not from nothing', () => {
    expect(sensor('neopixel', 'h2:VIN').pixelsPowered.has('s1')).toBe(true);
    expect(sensor('neopixel', 'h1:3V3').pixelsPowered.has('s1')).toBe(true);
    expect(sensor('neopixel', null).pixelsPowered.has('s1')).toBe(false);
  });
});

describe('IR obstacle sensor', () => {
  // OUT in j18, GND in j19, VCC in j20
  const ir = (near: boolean, vcc: string | null = 'h1:3V3') =>
    solve({
      parts: [part('ir1', 'ir', 'bb:j18', {near})],
      wires: [wire('h1:D4', 'bb:f18'), wire('h2:GND', 'bb:f19'), ...(vcc ? [wire(vcc, 'bb:f20')] : [])],
      pins: {4: {mode: 'in', pull: null, level: 0, pwm: null}},
      pressed: new Set(),
    });

  it('holds OUT high when clear and pulls it low when something is in front', () => {
    expect(ir(false).pinVolts[4]).toBeGreaterThan(3.0);
    expect(ir(true).pinVolts[4]).toBeLessThan(0.3);
    expect(ir(false).irPowered.has('ir1')).toBe(true);
  });

  it('warns and stays dark without power', () => {
    const r = ir(true, null);
    expect(r.irPowered.has('ir1')).toBe(false);
    expect(r.warnings.some((w) => w.key === 'ir-ir1')).toBe(true);
  });
});

