// Part catalogue. Each part is a set of legs on the 0.1" grid (like a Fritzing .fzp: connectors
// plus the buses that short some of them inside the part) and an electrical model the solver
// stamps. Offsets are in pitches: `dc` to the right (+x), `dr` toward the student (+z).

import {BB, P} from '../board/layout';
import {socketAt, type Socket} from './sockets';

export type PartType =
  | 'led'
  | 'rgbled'
  | 'resistor'
  | 'button'
  | 'pot'
  | 'buzzer'
  | 'ldr'
  | 'solar'
  | 'pir'
  | 'ultrasonic'
  | 'servo'
  | 'neopixel'
  | 'dht'
  | 'ir';

export type Leg = {name: string; dc: number; dr: number; hint: string};

export type LedColor = 'red' | 'green' | 'yellow' | 'blue' | 'white';

export type PartProps = {
  color?: LedColor;
  ohms?: number;
  /** pot wiper position 0..1 */
  pos?: number;
  /** light on an LDR or solar cell, 0 (dark) to 1 (full sun) */
  light?: number;
  /** PIR sees motion */
  motion?: boolean;
  /** something is in front of the IR sensor */
  near?: boolean;
  /** HC-SR04 target distance in cm */
  cm?: number;
  /** how many pixels the NeoPixel part has: a single pixel, a stick, a ring or a strip */
  pixels?: NeopixelSize;
  /** which DHT the sensor part is */
  dhtModel?: 'dht11' | 'dht22';
  /** an RGB LED's longest leg: common cathode (to GND, the default) or common anode (to 3V3) */
  common?: 'cathode' | 'anode';
  /** what the DHT measures */
  tempC?: number;
  humidity?: number;
};

export const NEOPIXEL_SIZES = {1: '1 pixel', 8: 'Stick of 8', 12: 'Ring of 12', 16: 'Ring of 16', 30: 'Strip of 30'} as const;
export type NeopixelSize = keyof typeof NEOPIXEL_SIZES;
export const pixelCount = (props: PartProps): number => props.pixels ?? 8;

/** what `count` chained pixels show for the bytes sent down DIN (GRB or GRBW), as r g b 0..1;
 * pixels past the data stay dark, and data past the last pixel falls off the end */
export function pixelColors(data: Uint8Array, bpp: number, count: number): Float32Array {
  const rgb = new Float32Array(count * 3);
  for (let i = 0; i < count && (i + 1) * bpp <= data.length; i++) {
    const o = i * bpp;
    const w = bpp === 4 ? data[o + 3] : 0;
    rgb[i * 3] = Math.min(255, data[o + 1] + w) / 255;
    rgb[i * 3 + 1] = Math.min(255, data[o] + w) / 255;
    rgb[i * 3 + 2] = Math.min(255, data[o + 2] + w) / 255;
  }
  return rgb;
}
export const DHT_RANGE = {
  dht11: {t: [0, 50], h: [20, 90], step: 1},
  dht22: {t: [-40, 80], h: [0, 100], step: 0.1},
} as const;
/** a DHT reading at the model's own resolution: whole numbers on a DHT11, tenths on a DHT22 */
export const formatDht = (props: PartProps, v: number) => ((props.dhtModel ?? 'dht11') === 'dht11' ? String(Math.round(v)) : v.toFixed(1));
/** area a part's body covers, relative to leg 0 before rotation (mm): nothing else may sit there */
export type Keepout = {x0: number; z0: number; x1: number; z1: number; top: number};

export type PartDef = {
  type: PartType;
  name: string;
  blurb: string;
  legs: Leg[];
  /** legs shorted together inside the part */
  buses?: string[][];
  defaults: PartProps;
  /** body footprint for collisions; small parts (LEDs, resistors) only occupy their holes */
  keepout?: Keepout;
  /** height of the tallest point above the breadboard, for routing wires over it */
  height: number;
};

export const LED_COLORS: Record<LedColor, {hex: string; vf: number}> = {
  red: {hex: '#ff3b30', vf: 1.9},
  yellow: {hex: '#ffcc00', vf: 2.0},
  green: {hex: '#30d158', vf: 2.1},
  blue: {hex: '#2f7dff', vf: 2.8},
  white: {hex: '#f4f7ff', vf: 2.9},
};

export const RESISTOR_VALUES = [100, 220, 330, 1000, 4700, 10000];

export const PARTS: Record<PartType, PartDef> = {
  led: {
    type: 'led',
    name: 'LED',
    blurb: 'Lights up when current flows from the long leg (+) to the short leg (−).',
    legs: [
      {name: 'A', dc: 0, dr: 0, hint: 'anode (+, long leg)'},
      {name: 'K', dc: 1, dr: 0, hint: 'cathode (−, short leg)'},
    ],
    height: 11,
    defaults: {color: 'red'},
  },
  rgbled: {
    type: 'rgbled',
    name: 'RGB LED',
    blurb: 'Three LEDs in one. Mix red, green and blue with PWM to make any colour.',
    legs: [
      {name: 'R', dc: 0, dr: 0, hint: 'red'},
      {name: 'K', dc: 1, dr: 0, hint: 'common leg (longest leg)'},
      {name: 'G', dc: 2, dr: 0, hint: 'green'},
      {name: 'B', dc: 3, dr: 0, hint: 'blue'},
    ],
    height: 11,
    defaults: {},
  },
  resistor: {
    type: 'resistor',
    name: 'Resistor',
    blurb: 'Limits current. Put one in series with every LED.',
    legs: [
      {name: '1', dc: 0, dr: 0, hint: 'leg'},
      {name: '2', dc: 4, dr: 0, hint: 'leg'},
    ],
    height: 4,
    defaults: {ohms: 220},
  },
  button: {
    type: 'button',
    name: 'Push button',
    blurb: 'Connects its left and right legs while you hold it down. Straddle the middle gap.',
    legs: [
      {name: '1', dc: 0, dr: 0, hint: 'left'},
      {name: '2', dc: 2, dr: 0, hint: 'right'},
      {name: '3', dc: 0, dr: 3, hint: 'left'},
      {name: '4', dc: 2, dr: 3, hint: 'right'},
    ],
    buses: [
      ['1', '3'],
      ['2', '4'],
    ],
    // a 6x6 mm body over the middle gap, between its two rows of legs
    keepout: {x0: -0.6, z0: 0.7, x1: 5.7, z1: 6.9, top: 5.5},
    height: 5.5,
    defaults: {},
  },
  pot: {
    type: 'pot',
    name: 'Knob',
    blurb: 'A knob module. SIG gives a voltage between GND and VCC: turn right for more.',
    legs: [
      {name: 'A', dc: 0, dr: 0, hint: 'GND'},
      {name: 'W', dc: 1, dr: 0, hint: 'SIG (signal)'},
      {name: 'B', dc: 2, dr: 0, hint: 'VCC (3V3)'},
    ],
    // module board over the top half, pins in row f: wire it from rows g to j
    keepout: {x0: -7.5, z0: -24.6, x1: 12.6, z1: 1.4, top: 16},
    height: 16,
    defaults: {pos: 0.5},
  },
  buzzer: {
    type: 'buzzer',
    name: 'Buzzer',
    blurb: 'Plays the frequency of a PWM pin. Use PWM(Pin(n), freq=440).',
    legs: [
      {name: '+', dc: 0, dr: 0, hint: '+'},
      {name: '-', dc: 3, dr: 0, hint: '−'},
    ],
    keepout: {x0: -2.2, z0: -6.1, x1: 9.8, z1: 6.1, top: 9.6},
    height: 9.6,
    defaults: {},
  },
  ldr: {
    type: 'ldr',
    name: 'Light sensor',
    blurb: 'An LDR: its resistance drops in bright light. Pair it with a 10 kΩ resistor.',
    legs: [
      {name: '1', dc: 0, dr: 0, hint: 'leg'},
      {name: '2', dc: 1, dr: 0, hint: 'leg'},
    ],
    height: 6,
    defaults: {light: 0.7},
  },
  solar: {
    type: 'solar',
    name: 'Solar cell',
    blurb: 'A mini 6 V, 60 mA solar panel on the desk. Its lead plugs into the breadboard: red +, black −. More light gives more voltage and current.',
    legs: [
      {name: '+', dc: 0, dr: 0, hint: '+ (red lead)'},
      {name: '-', dc: 1, dr: 0, hint: '− (black lead)'},
    ],
    // only the lead's plug is on the breadboard; the panel lies on the desk in front of it
    height: 7,
    defaults: {light: 0.8},
  },
  pir: {
    type: 'pir',
    name: 'Motion sensor',
    blurb: 'PIR motion module. D (OUT) goes high when it sees movement.',
    legs: [
      {name: 'GND', dc: 0, dr: 0, hint: '− (GND)'},
      {name: 'OUT', dc: 1, dr: 0, hint: 'D (signal out)'},
      {name: 'VCC', dc: 2, dr: 0, hint: '+ (3V3 or VIN)'},
    ],
    keepout: {x0: -9.5, z0: -25, x1: 14.6, z1: 1.4, top: 17},
    height: 17,
    defaults: {motion: false},
  },
  ultrasonic: {
    type: 'ultrasonic',
    name: 'Ultrasonic',
    blurb: 'HC-SR04 distance sensor. Pulse TRIG, time ECHO with time_pulse_us.',
    legs: [
      {name: 'VCC', dc: 0, dr: 0, hint: 'VCC (5 V)'},
      {name: 'TRIG', dc: 1, dr: 0, hint: 'TRIG'},
      {name: 'ECHO', dc: 2, dr: 0, hint: 'ECHO'},
      {name: 'GND', dc: 3, dr: 0, hint: 'GND'},
    ],
    // stands upright: header behind leg 0's row, transducers sticking out toward the student
    keepout: {x0: -18.7, z0: -1.4, x1: 26.3, z1: 18, top: 28},
    height: 28,
    defaults: {cm: 30},
  },
  servo: {
    type: 'servo',
    name: 'Servo',
    blurb: 'SG90. Drive the signal with PWM at 50 Hz: duty 26–128 sweeps 0–180°.',
    legs: [
      {name: 'GND', dc: 0, dr: 0, hint: 'GND (brown)'},
      {name: 'V+', dc: 1, dr: 0, hint: '5 V (red)'},
      {name: 'SIG', dc: 2, dr: 0, hint: 'signal (orange)'},
    ],
    keepout: {x0: -1.4, z0: -1.4, x1: 6.5, z1: 1.4, top: 14},
    height: 14,
    defaults: {},
  },
  neopixel: {
    type: 'neopixel',
    name: 'NeoPixel',
    blurb: 'WS2812 RGB LEDs chained on one data pin. Use neopixel.NeoPixel(Pin(n), count) with the count chosen here.',
    legs: [
      {name: 'VCC', dc: 0, dr: 0, hint: 'VCC (5 V)'},
      {name: 'DIN', dc: 1, dr: 0, hint: 'DIN (data in)'},
      {name: 'GND', dc: 2, dr: 0, hint: 'GND'},
    ],
    // a stick or ring standing up on its header (a 30-pixel strip lies on the desk instead)
    keepout: {x0: -6, z0: -1.6, x1: 11, z1: 1.6, top: 30},
    height: 30,
    defaults: {pixels: 8},
  },
  dht: {
    type: 'dht',
    name: 'Temp & humidity',
    blurb: 'A DHT11 or DHT22 sensor. Read it with dht.DHT11(Pin(n)).measure().',
    legs: [
      {name: 'VCC', dc: 0, dr: 0, hint: 'VCC (3.3–5 V)'},
      {name: 'DATA', dc: 1, dr: 0, hint: 'DATA'},
      {name: 'GND', dc: 2, dr: 0, hint: 'GND'},
    ],
    // the sensor's grille stands up from its legs (a DHT22 is the taller of the two)
    keepout: {x0: -5.5, z0: -3.2, x1: 10.6, z1: 3.2, top: 30},
    height: 30,
    defaults: {dhtModel: 'dht11', tempC: 24, humidity: 55},
  },
  ir: {
    type: 'ir',
    name: 'IR sensor',
    blurb: 'FC-51 IR obstacle sensor. OUT goes LOW when something is in front of it. Read it with Pin(n, Pin.IN).',
    // in the order printed on the module's header
    legs: [
      {name: 'OUT', dc: 0, dr: 0, hint: 'OUT (LOW = object)'},
      {name: 'GND', dc: 1, dr: 0, hint: 'GND'},
      {name: 'VCC', dc: 2, dr: 0, hint: 'VCC (3.3–5 V)'},
    ],
    // the module stands up on its header with the trimmer facing the student
    keepout: {x0: -4.6, z0: -1.4, x1: 9.7, z1: 4.6, top: 37},
    height: 37,
    defaults: {near: false},
  },
};

/** the tray's sections, close to Wokwi's so students find parts in the same places there */
export const TRAY_GROUPS: {title: string; types: PartType[]; battery?: true}[] = [
  {title: 'Basics', types: ['led', 'resistor', 'button', 'pot']},
  {title: 'Sensors', types: ['ldr', 'pir', 'ir', 'ultrasonic', 'dht']},
  {title: 'Lights & sound', types: ['rgbled', 'neopixel', 'buzzer']},
  {title: 'Motors', types: ['servo']},
  {title: 'Power', types: ['solar'], battery: true},
];

// ---------------------------------------------------------------------------------- instances

export type Part = {
  id: string;
  type: PartType;
  /** world position of leg 0 */
  x: number;
  z: number;
  /** quarter turns */
  rot: number;
  props: PartProps;
};

export function legOffset(leg: Leg, rot: number): [number, number] {
  let a = leg.dc * P;
  let b = leg.dr * P;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) [a, b] = [-b, a];
  return [a, b];
}

export function legPositions(type: PartType, x: number, z: number, rot: number): [number, number][] {
  return PARTS[type].legs.map((l) => {
    const [dx, dz] = legOffset(l, rot);
    return [x + dx, z + dz];
  });
}

/** which socket each leg sits in (undefined = leg in the air) */
export function legSockets(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>): (Socket | undefined)[] {
  return legPositions(p.type, p.x, p.z, p.rot).map(([x, z]) => socketAt(x, z, 0.6));
}

/** centre of the part's legs, used to place its body */
export function legCentre(type: PartType, rot: number): [number, number] {
  const pts = PARTS[type].legs.map((l) => legOffset(l, rot));
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
}

export function formatOhms(r: number) {
  if (r >= 1e6) return `${+(r / 1e6).toFixed(1)} MΩ`;
  if (r >= 1e3) return `${+(r / 1e3).toFixed(1)} kΩ`;
  return `${r} Ω`;
}

/** a part's keepout in world coordinates (axis-aligned after its quarter-turn rotation) */
export function keepoutWorld(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>) {
  const k = PARTS[p.type].keepout;
  if (!k) return null;
  const corners = [
    [k.x0, k.z0],
    [k.x1, k.z1],
  ].map(([x, z]) => {
    let [a, b] = [x, z];
    for (let i = 0; i < ((p.rot % 4) + 4) % 4; i++) [a, b] = [-b, a];
    return [p.x + a, p.z + b];
  });
  return {
    x0: Math.min(corners[0][0], corners[1][0]),
    x1: Math.max(corners[0][0], corners[1][0]),
    z0: Math.min(corners[0][1], corners[1][1]),
    z1: Math.max(corners[0][1], corners[1][1]),
    top: k.top,
  };
}

export type Rect = {x0: number; x1: number; z0: number; z1: number};
const EPS = 0.3;
export const rectsOverlap = (a: Rect, b: Rect) => a.x0 + EPS < b.x1 && b.x0 + EPS < a.x1 && a.z0 + EPS < b.z1 && b.z0 + EPS < a.z1;
export const inRect = (r: Rect, x: number, z: number) => x > r.x0 + EPS && x < r.x1 - EPS && z > r.z0 + EPS && z < r.z1 - EPS;

/** a module may overhang the breadboard's front and sides (it rests on its pins), but not its
 *  back edge, where the DevKit's headers, the DevKit and the OLED stand */
export const clearOfHeaders = (r: Rect) => r.z0 >= BB.cz - BB.d / 2 - 0.5;

/** what to call a leg where students see it: an LED's legs by polarity and length, others by
 *  their printed name ("GND", "TRIG"); `sign` drives the colour: + red, − dark, signal coloured */
export function legLabel(type: PartType, leg: string, props: PartProps = {}): {text: string; sign: '+' | '-' | null} {
  const hint = PARTS[type].legs.find((l) => l.name === leg)?.hint ?? leg;
  if (type === 'led') return leg === 'A' ? {text: '+ long leg', sign: '+'} : {text: '− short leg', sign: '-'};
  if (type === 'rgbled' && leg === 'K') return props.common === 'anode' ? {text: '+ longest leg', sign: '+'} : {text: '− longest leg', sign: '-'};
  if (type === 'buzzer' || type === 'solar') return leg === '+' ? {text: '+', sign: '+'} : {text: '−', sign: '-'};
  const short = hint.replace(/ \(.*\)$/, '');
  if (leg === 'GND' || /^(GND|−)/.test(short)) return {text: short === '−' ? '− GND' : short, sign: '-'};
  if (/^(VCC|V\+)$/.test(leg) || /^(VCC|V\+|\+)/.test(short)) return {text: short === '+' ? '+ power' : short, sign: '+'};
  return {text: short, sign: null};
}
