// Part catalogue. Each part is a set of legs on the 0.1" grid (like a Fritzing .fzp: connectors
// plus the buses that short some of them inside the part) and an electrical model the solver
// stamps. Offsets are in pitches: `dc` to the right (+x), `dr` toward the student (+z).

import {P} from '../board/layout';
import {socketAt, type Socket} from './sockets';

export type PartType =
  | 'led'
  | 'rgbled'
  | 'resistor'
  | 'button'
  | 'pot'
  | 'buzzer'
  | 'ldr'
  | 'pir'
  | 'ultrasonic'
  | 'servo';

export type Leg = {name: string; dc: number; dr: number; hint: string};

export type LedColor = 'red' | 'green' | 'yellow' | 'blue' | 'white';

export type PartProps = {
  color?: LedColor;
  ohms?: number;
  /** pot wiper position 0..1 */
  pos?: number;
  /** LDR light level 0..1 */
  light?: number;
  /** PIR sees motion */
  motion?: boolean;
  /** HC-SR04 target distance in cm */
  cm?: number;
};

export type PartDef = {
  type: PartType;
  name: string;
  blurb: string;
  legs: Leg[];
  /** legs shorted together inside the part */
  buses?: string[][];
  defaults: PartProps;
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
    defaults: {color: 'red'},
  },
  rgbled: {
    type: 'rgbled',
    name: 'RGB LED',
    blurb: 'Three LEDs in one. Mix red, green and blue with PWM to make any colour.',
    legs: [
      {name: 'R', dc: 0, dr: 0, hint: 'red'},
      {name: 'K', dc: 1, dr: 0, hint: 'common − (longest leg)'},
      {name: 'G', dc: 2, dr: 0, hint: 'green'},
      {name: 'B', dc: 3, dr: 0, hint: 'blue'},
    ],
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
    defaults: {},
  },
  pot: {
    type: 'pot',
    name: 'Potentiometer',
    blurb: 'A knob. The middle leg gives a voltage between the two outer legs.',
    legs: [
      {name: 'A', dc: 0, dr: 0, hint: 'end'},
      {name: 'W', dc: 1, dr: 0, hint: 'wiper (middle)'},
      {name: 'B', dc: 2, dr: 0, hint: 'end'},
    ],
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
    defaults: {},
  },
  ldr: {
    type: 'ldr',
    name: 'Light sensor',
    blurb: 'An LDR: its resistance drops in bright light. Pair it with a 10 kΩ resistor.',
    legs: [
      {name: '1', dc: 0, dr: 0, hint: 'leg'},
      {name: '2', dc: 2, dr: 0, hint: 'leg'},
    ],
    defaults: {light: 0.7},
  },
  pir: {
    type: 'pir',
    name: 'Motion sensor',
    blurb: 'HC-SR501 PIR. OUT goes high when it sees movement.',
    legs: [
      {name: 'VCC', dc: 0, dr: 0, hint: 'VCC (5 V)'},
      {name: 'OUT', dc: 1, dr: 0, hint: 'OUT'},
      {name: 'GND', dc: 2, dr: 0, hint: 'GND'},
    ],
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
    defaults: {},
  },
};

export const TRAY_ORDER: PartType[] = ['led', 'resistor', 'button', 'pot', 'buzzer', 'rgbled', 'ldr', 'pir', 'ultrasonic', 'servo'];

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
