// Nets + a small DC solver. Nets are built with union-find over sockets, part legs, part buses
// and jumpers (Fritzing walks these links on every query; we rebuild once per change). The
// solver is modified nodal analysis with Norton sources and a piecewise-linear LED model,
// iterated until every diode's on/off state agrees with the voltages.

import {PARTS, LED_COLORS, type Part} from './parts';
import {legSockets} from './parts';
import {SOCKET_BY_ID} from './sockets';

export type Wire = {id: string; a: string; b: string; color: string};

export type PinState = {
  mode: 'in' | 'out' | 'od';
  pull: 'up' | 'down' | null;
  level: 0 | 1;
  pwm: {freq: number; duty: number} | null;
};

export type SolveInput = {
  parts: Part[];
  wires: Wire[];
  pins: Record<number, PinState>;
  /** button part ids currently held down */
  pressed: ReadonlySet<string>;
  /** board rail voltages; USB power when left out */
  rails?: {v5: number; v33: number};
};

export type Warning = {key: string; text: string; partId?: string; level: 'info' | 'warn' | 'danger'};

export type SolveResult = {
  netOf: (key: string) => string;
  volts: (key: string) => number | null;
  pinVolts: Float64Array;
  pinFloating: boolean[];
  leds: Record<string, number>;
  rgb: Record<string, [number, number, number]>;
  onboardLed: number;
  buzzers: Record<string, number>;
  servos: Record<string, number | null>;
  /** echo pulse length in µs that each GPIO would measure, 0 = no echo */
  echoUs: Float64Array;
  /** [temperature, humidity] a DHT answers with on each GPIO (pin * 2), NaN = none */
  dht: Float64Array;
  /** NeoPixel part ids with enough supply to light */
  pixelsPowered: Set<string>;
  /** IR sensor part ids with power, so their indicator LEDs light */
  irPowered: Set<string>;
  warnings: Warning[];
  shorted: boolean;
};

const V33 = 3.3;
const GPIO_R = 30;
const PULL_R = 45_000;
const GMIN = 1e-9;
const LED_RS = 12;

// ---------------------------------------------------------------------------------- union-find

class DSU {
  parent = new Map<string, string>();
  find(a: string): string {
    let p = this.parent.get(a);
    if (p === undefined) {
      this.parent.set(a, a);
      return a;
    }
    if (p === a) return a;
    p = this.find(p);
    this.parent.set(a, p);
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    // keep fixed board nets (GND, 3V3, GPIOn) as the root so names stay readable
    if (/^(GND|3V3|5V|EN|GPIO)/.test(rb) && !/^(GND|3V3|5V|EN)$/.test(ra)) this.parent.set(ra, rb);
    else this.parent.set(rb, ra);
  }
}

export function buildNets(parts: Part[], wires: Wire[]) {
  const dsu = new DSU();
  for (const n of ['GND', '3V3', '5V', 'EN']) dsu.find(n);
  // GND first so that it stays the root of anything shorted to it
  for (const p of parts) {
    const def = PARTS[p.type];
    legSockets(p).forEach((s, i) => {
      if (s) dsu.union(s.bus, `${p.id}:${def.legs[i].name}`);
    });
    for (const bus of def.buses ?? []) for (let i = 1; i < bus.length; i++) dsu.union(`${p.id}:${bus[0]}`, `${p.id}:${bus[i]}`);
  }
  for (const w of wires) {
    const a = SOCKET_BY_ID.get(w.a);
    const b = SOCKET_BY_ID.get(w.b);
    if (a && b) dsu.union(a.bus, b.bus);
  }
  return dsu;
}

// ---------------------------------------------------------------------------------- elements

export type El =
  | {k: 'R'; a: string; b: string; r: number}
  /** a source of v volts behind r ohms, from b (GND when left out) to a */
  | {k: 'V'; a: string; b?: string; v: number; r: number; tag?: string}
  | {k: 'D'; a: string; b: string; vf: number; rs: number; tag: string};

function solveLinear(A: Float64Array[], rhs: Float64Array): Float64Array {
  const n = rhs.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (piv !== c) {
      [A[c], A[piv]] = [A[piv], A[c]];
      [rhs[c], rhs[piv]] = [rhs[piv], rhs[c]];
    }
    const d = A[c][c];
    if (Math.abs(d) < 1e-30) continue;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (f === 0) continue;
      const row = A[r];
      const prow = A[c];
      for (let k = c; k < n; k++) row[k] -= f * prow[k];
      rhs[r] -= f * rhs[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = rhs[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = Math.abs(A[r][r]) < 1e-30 ? 0 : s / A[r][r];
  }
  return x;
}

/** node voltages for a set of elements; diodes are iterated to a consistent on/off state */
export function analyse(els: El[], node: (k: string) => string) {
  const idx = new Map<string, number>();
  const gnd = node('GND');
  const id = (k: string) => {
    const n = node(k);
    if (n === gnd) return -1;
    let i = idx.get(n);
    if (i === undefined) idx.set(n, (i = idx.size));
    return i;
  };
  const pins = els.map((e) => (e.k === 'V' && !e.b ? [id(e.a), -1] : [id(e.a), id(e.b!)]));
  const n = idx.size;
  const on = els.map(() => false);
  let x: Float64Array = new Float64Array(n);
  const V = (i: number) => (i < 0 ? 0 : x[i]);
  for (let iter = 0; iter < 30; iter++) {
    const A = Array.from({length: n}, () => new Float64Array(n));
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) A[i][i] += GMIN;
    const G = (p: number, q: number, g: number) => {
      if (p >= 0) A[p][p] += g;
      if (q >= 0) A[q][q] += g;
      if (p >= 0 && q >= 0) {
        A[p][q] -= g;
        A[q][p] -= g;
      }
    };
    els.forEach((e, i) => {
      const [p, q] = pins[i];
      if (e.k === 'R') G(p, q, 1 / Math.max(e.r, 1e-3));
      else if (e.k === 'V') {
        G(p, q, 1 / e.r);
        if (p >= 0) b[p] += e.v / e.r;
        if (q >= 0) b[q] -= e.v / e.r;
      } else if (on[i]) {
        const g = 1 / e.rs;
        G(p, q, g);
        if (p >= 0) b[p] += e.vf * g;
        if (q >= 0) b[q] -= e.vf * g;
      } else G(p, q, GMIN);
    });
    x = solveLinear(A, b);
    let changed = false;
    els.forEach((e, i) => {
      if (e.k !== 'D') return;
      const vd = V(pins[i][0]) - V(pins[i][1]);
      const want = on[i] ? vd - e.vf > -1e-9 : vd > e.vf;
      if (want !== on[i]) {
        on[i] = want;
        changed = true;
      }
    });
    if (!changed) break;
  }
  const volts = (k: string) => {
    const n2 = node(k);
    if (n2 === gnd) return 0;
    const i = idx.get(n2);
    return i === undefined ? null : x[i];
  };
  const current = (i: number) => {
    const e = els[i];
    const [p, q] = pins[i];
    if (e.k === 'R') return (V(p) - V(q)) / e.r;
    if (e.k === 'V') return (e.v - V(p) + V(q)) / e.r;
    return on[i] ? (V(p) - V(q) - e.vf) / e.rs : 0;
  };
  return {volts, current, touched: (k: string) => idx.has(node(k)) || node(k) === gnd};
}

// ---------------------------------------------------------------------------------- the circuit

/** resistors, pots, LDRs and held buttons: what an ohmmeter sees with the power off */
export function passiveEls(p: Part, pressed: ReadonlySet<string>): El[] {
  const L = (name: string) => `${p.id}:${name}`;
  switch (p.type) {
    case 'resistor':
      return [{k: 'R', a: L('1'), b: L('2'), r: p.props.ohms ?? 220}];
    case 'button':
      return pressed.has(p.id) ? [{k: 'R', a: L('1'), b: L('2'), r: 0.05}] : [];
    case 'pot': {
      const pos = Math.min(1, Math.max(0, p.props.pos ?? 0.5));
      // A = GND pin, B = VCC pin: turning right (pos -> 1) moves the wiper toward VCC
      return [
        {k: 'R', a: L('A'), b: L('W'), r: Math.max(1, pos * 10_000)},
        {k: 'R', a: L('W'), b: L('B'), r: Math.max(1, (1 - pos) * 10_000)},
      ];
    }
    case 'ldr': {
      const light = Math.min(1, Math.max(0, p.props.light ?? 0.5));
      return [{k: 'R', a: L('1'), b: L('2'), r: 10 ** (5.3 - 3 * light)}];
    }
    default:
      return [];
  }
}

const SOLAR_VOC = 6;
const SOLAR_ISC = 0.06;
/** a mini panel as a source behind a resistance; volts and current both rise with light.
 *  shortcut: a straight-line I–V with no knee at the max power point; fine for LEDs and meters */
export function solarSource(light: number) {
  const l = Math.min(1, Math.max(0, light));
  if (l < 0.01) return {v: 0, r: 1e6};
  const v = SOLAR_VOC * (0.75 + 0.25 * l);
  return {v, r: v / (SOLAR_ISC * l)};
}

export function solve(input: SolveInput): SolveResult {
  const {parts, wires, pins, pressed} = input;
  const {v5, v33} = input.rails ?? {v5: 5, v33: V33};
  const dsu = buildNets(parts, wires);
  const node = (k: string) => dsu.find(k);
  const warnings: Warning[] = [];
  const els: El[] = [
    {k: 'V', a: '3V3', v: v33, r: 0.05, tag: 'rail3'},
    {k: 'V', a: '5V', v: v5, r: 0.05, tag: 'rail5'},
    {k: 'V', a: 'EN', v: v33, r: 10_000},
    // DevKit blue LED on GPIO2 through its 1 kΩ resistor
    {k: 'D', a: 'GPIO2', b: 'GND', vf: 2.55, rs: 1000, tag: 'onboard'},
  ];
  // how many things touch each net, to spot floating inputs
  const degree = new Map<string, number>();
  const touch = (k: string) => degree.set(node(k), (degree.get(node(k)) ?? 0) + 1);

  for (const [pinS, st] of Object.entries(pins)) {
    const net = `GPIO${pinS}`;
    if (st.mode === 'out' || (st.mode === 'od' && st.level === 0)) {
      const v = st.pwm ? v33 * st.pwm.duty : st.level ? v33 : 0;
      els.push({k: 'V', a: net, v, r: GPIO_R, tag: `pin${pinS}`});
    }
    if (st.pull === 'up') els.push({k: 'V', a: net, v: v33, r: PULL_R});
    if (st.pull === 'down') els.push({k: 'R', a: net, b: 'GND', r: PULL_R});
  }

  const pirOut: {part: Part; el: El & {k: 'V'}}[] = [];
  const irOut: {part: Part; el: El & {k: 'V'}}[] = [];
  for (const p of parts) {
    const L = (name: string) => `${p.id}:${name}`;
    const connected = legSockets(p);
    PARTS[p.type].legs.forEach((leg, i) => connected[i] && touch(L(leg.name)));
    switch (p.type) {
      case 'led':
        els.push({k: 'D', a: L('A'), b: L('K'), vf: LED_COLORS[p.props.color ?? 'red'].vf, rs: LED_RS, tag: p.id});
        break;
      case 'rgbled': {
        const anode = p.props.common === 'anode';
        (['R', 'G', 'B'] as const).forEach((c, i) => {
          const [a, b] = anode ? [L('K'), L(c)] : [L(c), L('K')];
          els.push({k: 'D', a, b, vf: [1.9, 2.1, 2.8][i], rs: LED_RS, tag: `${p.id}#${i}`});
        });
        break;
      }
      case 'buzzer':
        els.push({k: 'R', a: L('+'), b: L('-'), r: 100});
        break;
      case 'pir': {
        els.push({k: 'R', a: L('VCC'), b: L('GND'), r: 50_000});
        const el = {k: 'V' as const, a: L('OUT'), v: 0, r: 200};
        els.push(el);
        pirOut.push({part: p, el});
        break;
      }
      case 'ultrasonic':
        els.push({k: 'R', a: L('VCC'), b: L('GND'), r: 1_000});
        els.push({k: 'R', a: L('TRIG'), b: L('GND'), r: 100_000});
        break;
      case 'servo':
        els.push({k: 'R', a: L('V+'), b: L('GND'), r: 500});
        els.push({k: 'R', a: L('SIG'), b: L('GND'), r: 100_000});
        break;
      case 'ir': {
        els.push({k: 'R', a: L('VCC'), b: L('GND'), r: 3_000});
        const el = {k: 'V' as const, a: L('OUT'), v: 0, r: 1_000};
        els.push(el);
        irOut.push({part: p, el});
        break;
      }
      case 'neopixel':
        els.push({k: 'R', a: L('VCC'), b: L('GND'), r: 1_000});
        els.push({k: 'R', a: L('DIN'), b: L('GND'), r: 100_000});
        break;
      case 'dht':
        els.push({k: 'R', a: L('VCC'), b: L('GND'), r: 5_000});
        els.push({k: 'R', a: L('DATA'), b: L('GND'), r: 100_000});
        break;
      case 'solar':
        els.push({k: 'V', a: L('+'), b: L('-'), ...solarSource(p.props.light ?? 0.8)});
        break;
      default:
        els.push(...passiveEls(p, pressed));
    }
  }

  let sol = analyse(els, node);
  const vAt = (k: string) => sol.volts(k) ?? 0;
  // PIR output depends on the sensor being powered: settle that, then re-solve
  if (pirOut.length) {
    let again = false;
    for (const {part, el} of pirOut) {
      // the kit's PIR module has its own regulator: 3V3 or VIN both work
      const powered = vAt(`${part.id}:VCC`) - vAt(`${part.id}:GND`) > 2.7;
      const v = powered && part.props.motion ? v33 : 0;
      if (el.v !== v) {
        el.v = v;
        again = true;
      }
      if (!powered && part.props.motion) {
        warnings.push({key: `pir-${part.id}`, partId: part.id, level: 'info', text: 'The motion sensor needs power: connect + to 3V3 or VIN and − to GND.'});
      }
    }
    if (again) sol = analyse(els, node);
  }
  // the IR module's comparator pulls OUT low when it sees something; otherwise its pull-up holds OUT at VCC
  const irPowered = new Set<string>();
  if (irOut.length) {
    let again = false;
    for (const {part, el} of irOut) {
      const vcc = vAt(`${part.id}:VCC`);
      const powered = vcc - vAt(`${part.id}:GND`) > 3.0;
      if (powered) irPowered.add(part.id);
      const v = powered && !part.props.near ? vcc : 0;
      if (Math.abs(el.v - v) > 1e-6) {
        el.v = v;
        again = true;
      }
      if (!powered && part.props.near) {
        warnings.push({key: `ir-${part.id}`, partId: part.id, level: 'info', text: 'The IR sensor needs power: connect VCC to 3V3 and GND to GND.'});
      }
    }
    if (again) sol = analyse(els, node);
  }

  // ------------------------------------------------------------------ read back
  const leds: Record<string, number> = {};
  const rgb: Record<string, [number, number, number]> = {};
  let onboardLed = 0;
  let shorted = false;
  const brightness = (i: number, full = 0.012) => Math.min(1, Math.sqrt(Math.max(0, i) / full));

  els.forEach((e, i) => {
    const cur = sol.current(i);
    if (e.k === 'D') {
      if (e.tag === 'onboard') onboardLed = brightness(cur, 0.0006);
      else if (e.tag.includes('#')) {
        const [pid, ch] = e.tag.split('#');
        (rgb[pid] ??= [0, 0, 0])[+ch] = brightness(cur);
      } else leds[e.tag] = brightness(cur);
      if (e.tag !== 'onboard' && cur > 0.025) {
        const pid = e.tag.split('#')[0];
        warnings.push({
          key: `hot-${pid}`,
          partId: pid,
          level: 'danger',
          text: `Too much current: ${(cur * 1000).toFixed(0)} mA through the LED. Add a resistor (220 Ω) in series, or it will burn out.`,
        });
      }
      if (e.tag !== 'onboard' && !e.tag.includes('#')) {
        const vd = vAt(e.a) - vAt(e.b);
        if (vd < -1.2) {
          warnings.push({key: `rev-${e.tag}`, partId: e.tag, level: 'warn', text: 'This LED is backwards: the long leg (+) should face the pin, the short leg (−) GND.'});
        }
      }
    } else if (e.k === 'V' && e.tag) {
      if ((e.tag === 'rail3' || e.tag === 'rail5') && Math.abs(cur) > 0.6) {
        shorted = true;
        warnings.push({key: `short-${e.tag}`, level: 'danger', text: `Short circuit! ${e.tag === 'rail3' ? '3V3' : 'VIN (5 V)'} is connected straight to GND. Check your wires.`});
      } else if (e.tag.startsWith('pin') && Math.abs(cur) > 0.04) {
        warnings.push({key: `over-${e.tag}`, level: 'danger', text: `GPIO${e.tag.slice(3)} is overloaded (${Math.abs(cur * 1000).toFixed(0)} mA). Is it wired straight to GND or 3V3?`});
      }
    }
  });

  const pinVolts = new Float64Array(40);
  const pinFloating: boolean[] = new Array(40).fill(false);
  for (let g = 0; g < 40; g++) {
    const net = `GPIO${g}`;
    pinVolts[g] = vAt(net);
    const st = pins[g];
    const root = node(net);
    if (st && st.mode === 'in' && !st.pull && (degree.get(root) ?? 0) === 0 && !/^(GND|3V3|5V|EN)$/.test(root)) pinFloating[g] = true;
    if (pinVolts[g] > 3.6)
      warnings.push({key: `high-${net}`, level: 'danger', text: `${net} is getting ${pinVolts[g].toFixed(1)} V, but ESP32 pins take 3.3 V at most. Add a voltage divider (two resistors) in front of it.`});
  }

  // GPIO nets reachable from a net directly or through one resistor
  const gpioNear = (k: string): number[] => {
    const n0 = node(k);
    const out: number[] = [];
    const add = (n: string) => {
      const m = /^GPIO(\d+)$/.exec(n);
      if (m && !out.includes(+m[1])) out.push(+m[1]);
    };
    add(n0);
    for (const e of els) {
      if (e.k !== 'R' || e.r > 22_000) continue;
      if (node(e.a) === n0) add(node(e.b));
      if (node(e.b) === n0) add(node(e.a));
    }
    return out;
  };
  const pwmOn = (k: string) => {
    for (const g of gpioNear(k)) {
      const st = pins[g];
      if (st?.mode === 'out' && st.pwm && st.pwm.duty > 0.01 && st.pwm.duty < 0.99) return st.pwm;
    }
    return null;
  };

  const buzzers: Record<string, number> = {};
  const servos: Record<string, number | null> = {};
  const echoUs = new Float64Array(40);
  const dht = new Float64Array(80).fill(NaN);
  const pixelsPowered = new Set<string>();
  for (const p of parts) {
    const L = (name: string) => `${p.id}:${name}`;
    if (p.type === 'buzzer') {
      const pwm = pwmOn(L('+')) ?? pwmOn(L('-'));
      const powered = Math.abs(vAt(L('+')) - vAt(L('-'))) > 0.3 || pwm !== null;
      buzzers[p.id] = pwm && powered && sol.touched(L('-')) ? pwm.freq : 0;
    } else if (p.type === 'servo') {
      const powered = vAt(L('V+')) - vAt(L('GND')) > 3.0;
      const pwm = pwmOn(L('SIG'));
      if (!powered || !pwm) servos[p.id] = null;
      else {
        const pulseMs = (pwm.duty / pwm.freq) * 1000;
        servos[p.id] = pulseMs < 0.3 || pulseMs > 3 ? null : Math.min(180, Math.max(0, ((pulseMs - 0.5) / 2) * 180));
      }
      if (!powered && pwm) warnings.push({key: `servo-${p.id}`, partId: p.id, level: 'info', text: 'The servo has a signal but no power: connect its red wire to VIN and brown to GND.'});
    } else if (p.type === 'dht') {
      if (vAt(L('VCC')) - vAt(L('GND')) > 3.0) {
        for (const g of gpioNear(L('DATA'))) {
          dht[g * 2] = p.props.tempC ?? 24;
          dht[g * 2 + 1] = p.props.humidity ?? 55;
        }
      }
    } else if (p.type === 'neopixel') {
      // WS2812s want 5 V; at 3.3 V they still light, as students find on real boards
      if (vAt(L('VCC')) - vAt(L('GND')) > 3.0) pixelsPowered.add(p.id);
    } else if (p.type === 'ultrasonic') {
      const vcc = vAt(L('VCC')) - vAt(L('GND'));
      const trig = gpioNear(L('TRIG')).filter((g) => pins[g]?.mode === 'out');
      if (vcc > 4.5 && trig.length) {
        const cm = Math.min(400, Math.max(2, p.props.cm ?? 30));
        for (const g of gpioNear(L('ECHO'))) echoUs[g] = cm * 58;
      } else if (vcc > 0.5 && vcc <= 4.5) {
        const sagged = node(L('VCC')) === node('5V');
        const text = sagged ? `The HC-SR04 needs 5 V but the 5 V rail is down to ${v5.toFixed(1)} V: charge the battery or plug USB back in.` : 'The HC-SR04 needs 5 V: connect VCC to VIN, not 3V3.';
        warnings.push({key: `us-${p.id}`, partId: p.id, level: 'info', text});
      }
    }
  }

  return {
    netOf: node,
    volts: (k) => sol.volts(k),
    pinVolts,
    pinFloating,
    leds,
    rgb,
    onboardLed,
    buzzers,
    servos,
    echoUs,
    dht,
    pixelsPowered,
    irPowered,
    warnings,
    shorted,
  };
}
